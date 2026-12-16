import type { z } from 'zod';
import type { fitSettings, preferences, suggestion } from '@/contract/v1';
import { explain, preferencesSchema, settingsSchema, type Preferences } from '@/domain/schemas';
import { applySuggestion, suggestBandChanges, type BandSuggestion, type FeedbackObservation } from '@/engine/feedback';
import { fabricGroup } from '@/engine/score';
import { FIELD_LABELS, defaultSettings } from '@/engine/settings';
import { SCORED_FIELDS, type EngineSettings, type GarmentInput, type RegionRatings, type ScoredField } from '@/engine/types';
import type { Db } from '../db/db';
import { camel, insert, lock, stale } from '../db/rows';
import { listGarments, toReference } from './garments';
import { Problem } from './problem';

export interface SettingsVersion { number: number; parent: number | null; reason: string; settings: EngineSettings; createdAt: string }
const STARTING = 'Starting assumptions';

export const settingsHistory = async (db: Db): Promise<SettingsVersion[]> => {
  await currentSettings(db);
  return (await db.query('select number, parent, reason, settings, created_at from settings_versions order by number desc')).map((r) => camel(r));
};
/** Everyone starts with the same assumptions, written down the first time they are needed. */
export async function currentSettings(db: Db): Promise<SettingsVersion> {
  const latest = async () => (await db.query('select number, parent, reason, settings, created_at from settings_versions order by number desc limit 1')).map((r) => camel<SettingsVersion>(r))[0];
  const found = await latest();
  if (found) return found;
  await insert(db, 'settings_versions', [{ number: 1, parent: null, reason: STARTING, settings: defaultSettings }], 'skip');
  return (await latest())!;
}
async function add(db: Db, parent: number | null, reason: string, settings: EngineSettings): Promise<SettingsVersion> {
  const current = await currentSettings(db);
  await insert(db, 'settings_versions', [{ number: current.number + 1, parent, reason, settings }]);
  return currentSettings(db);
}

/** Always adds a version. Nothing is edited in place. `seen` is the version the change was made from. */
export async function saveSettings(db: Db, input: unknown, reason: string, seen?: number): Promise<SettingsVersion> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) throw new Problem('invalid', explain(parsed.error));
  await lock(db, 'settings');
  const current = await currentSettings(db);
  if (seen !== undefined && seen !== current.number) throw stale(await fitView(db));
  return add(db, current.number, reason, parsed.data);
}

/** Restores the version before the current one, as a new version. Repeating it walks further back. */
export async function undoSettings(db: Db): Promise<SettingsVersion> {
  await lock(db, 'settings');
  const current = await currentSettings(db);
  const previous = (await settingsHistory(db)).find((v) => v.number === current.parent);
  if (!previous) throw new Problem('invalid', 'There is nothing earlier to go back to.');
  return add(db, previous.parent, `Undid version ${current.number}`, previous.settings);
}
export async function fitView(db: Db): Promise<z.output<typeof fitSettings>> {
  const history = await settingsHistory(db);
  const { number, parent, settings } = history[0]!;
  return { version: number, parent, settings, history: history.map((v) => ({ version: v.number, reason: v.reason, createdAt: v.createdAt })) };
}

// Preferences -------------------------------------------------------------------
/** Version 0 means nothing was ever saved, so these are the defaults. */
export async function getPreferences(db: Db): Promise<z.output<typeof preferences>> {
  const [row] = await db.query<{ data: object; version: number }>('select data, version from preferences');
  return { ...preferencesSchema.parse(row?.data ?? {}), version: row?.version ?? 0 };
}
export async function updatePreferences(db: Db, { version, ...patch }: Partial<Preferences> & { version: number }): Promise<z.output<typeof preferences>> {
  await lock(db, 'preferences');
  const { version: now, ...current } = await getPreferences(db);
  if (version !== now) throw stale({ ...current, version: now });
  await setPreferences(db, { ...current, ...patch });
  return getPreferences(db);
}
export async function setPreferences(db: Db, input: unknown): Promise<void> {
  await db.query('insert into preferences (data) values ($1::jsonb) on conflict (owner_id) do update set data = excluded.data', [JSON.stringify(preferencesSchema.parse(input))]);
}

// Learning ----------------------------------------------------------------------
const valuesOf = (g: GarmentInput): Partial<Record<ScoredField, number>> =>
  Object.fromEntries(SCORED_FIELDS.filter((f) => g.measurements[f] && !g.conflicts.includes(f)).map((f) => [f, g.measurements[f]!.cm]));

/** Every rating that could teach the trial ranges something, one identity per physical tee. */
export async function observations(db: Db): Promise<FeedbackObservation[]> {
  const out: FeedbackObservation[] = [];
  // The trial ranges describe ordinary crew-neck tees, so nothing else may move them.
  const teaches = (g: Pick<GarmentInput, 'category' | 'cut'>) => g.category === 'tshirt' && g.cut === 'standard';
  const outcomes = await db.query<{ product_id: string; size: string; garment_id: string | null; product_title: string; ratings: RegionRatings; happened_on: string; garment: GarmentInput }>(
    "select o.product_id, o.size, o.garment_id, o.product_title, o.ratings, o.happened_on, p.input -> 'garment' as garment from outcomes o join predictions p on p.id = o.prediction_id order by o.seq");
  for (const o of outcomes) {
    const fabric = fabricGroup(o.garment.stretch);
    if (fabric && teaches(o.garment)) out.push({ itemId: `${o.product_id}/${o.size}`, label: o.product_title, fabric, isSeed: false, loggedAt: o.happened_on, valuesCm: valuesOf(o.garment), ratings: o.ratings });
  }
  for (const g of await listGarments(db)) {
    const ref = toReference(g);
    const fabric = fabricGroup(g.stretch);
    if (!fabric || !teaches(ref)) continue;
    // A tee added from the log is the same tee it was there.
    const logged = outcomes.find((o) => o.garment_id === g.id);
    const itemId = logged ? `${logged.product_id}/${logged.size}` : g.id;
    for (const w of g.wears) out.push({ itemId, label: ref.label, fabric, isSeed: g.isSeed, loggedAt: w.wornOn, valuesCm: valuesOf(ref), ratings: w.ratings });
  }
  return out;
}

export async function openSuggestions(db: Db): Promise<BandSuggestion[]> {
  const decided = await db.query<{ suggestion_id: string; decision: string; suggestion: BandSuggestion }>('select suggestion_id, decision, suggestion from suggestion_decisions');
  const dismissed = new Set(decided.filter((d) => d.decision === 'dismissed').map((d) => d.suggestion_id));
  const spent = decided.filter((d) => d.decision === 'accepted').map((d) => d.suggestion);
  return suggestBandChanges(await observations(db), (await currentSettings(db)).settings, spent).filter((s) => !dismissed.has(s.id));
}
export async function decideSuggestion(db: Db, id: string, decision: 'accepted' | 'dismissed'): Promise<void> {
  await lock(db, 'settings');
  const found = (await openSuggestions(db)).find((s) => s.id === id);
  if (!found) throw new Problem('not_found', 'That suggestion is no longer open.');
  const saved = decision === 'accepted' ? await saveSettings(db, applySuggestion((await currentSettings(db)).settings, found), `Accepted: ${found.reason}`) : null;
  await db.query(`insert into suggestion_decisions (suggestion_id, decision, suggestion, settings_version) values ($1, $2, $3::jsonb, $4)
    on conflict (owner_id, suggestion_id) do update set decision = excluded.decision, suggestion = excluded.suggestion, settings_version = excluded.settings_version`, [id, decision, JSON.stringify(found), saved?.number ?? null]);
}
export const suggestionViews = async (db: Db): Promise<z.output<typeof suggestion>[]> =>
  (await openSuggestions(db)).map((s) => ({ id: s.id, field: s.field, label: FIELD_LABELS[s.field], fabric: s.fabric, before: s.before, after: s.after, reason: s.reason }));
