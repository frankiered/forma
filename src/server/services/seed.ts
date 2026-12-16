import { explain, seedSchema } from '@/domain/schemas';
import type { Db } from '../db/db';
import { insert, lock } from '../db/rows';
import { createBody } from './body';
import { createGarment } from './garments';
import { Problem } from './problem';
import { currentSettings, getPreferences, saveSettings, setPreferences } from './settings';

/** Nothing of your own is here yet. Settings and preferences do not count. */
export const isEmpty = async (db: Db): Promise<boolean> =>
  (await db.query<{ empty: boolean }>(`select not (${['body_snapshots', 'garments', 'products', 'outcomes'].map((t) => `exists (select 1 from ${t})`).join(' or ')}) as empty`))[0]!.empty;

/**
 * Loads a starting file into an empty account. Each item is remembered by its key, so a second run adds nothing,
 * changes nothing and does not bring back what was deleted.
 */
export async function importSeed(db: Db, raw: unknown): Promise<{ added: number; skipped: number }> {
  const parsed = seedSchema.safeParse(raw);
  if (!parsed.success) throw new Problem('invalid', `The seed file is not valid. ${explain(parsed.error)}`);
  const seed = parsed.data;
  await lock(db, 'restore');
  const seen = new Set((await db.query<{ seed_key: string }>('select seed_key from seed_items')).map((r) => r.seed_key));
  const started = [...seen].some((k) => k.startsWith(`${seed.seedId}/`));
  if (!started && !(await isEmpty(db))) throw new Problem('invalid', 'A starting file can only be loaded into an empty account.');

  const result = { added: 0, skipped: 0 };
  const once = async (key: string, kind: string, create: () => Promise<string>) => {
    const seedKey = `${seed.seedId}/${key}`;
    if (seen.has(seedKey)) return void result.skipped++;
    await insert(db, 'seed_items', [{ seedKey, kind, entityId: await create() }]);
    result.added++;
  };
  const { seedKey, label, measuredOn, notes, ...data } = seed.body;
  await once(seedKey, 'body', async () => (await createBody(db, { label, measuredOn, notes, data })).id);
  for (const { seedKey: key, measurements, ...g } of seed.garments) {
    await once(key, 'garment', async () => (await createGarment(db, {
      ...g, isReference: true,
      measurements: Object.fromEntries(Object.entries(measurements).map(([field, cm]) => [field, { originalValue: cm, originalUnit: 'cm' as const, washState: g.washState, source: 'Own tape measure, flat, rested' }])),
    }, { isSeed: true })).id);
  }
  await once('calibration', 'settings', async () => {
    const { bands, silhouetteWarning } = seed.calibration;
    const expand = (b: typeof bands.low) => Object.fromEntries(Object.entries(b).map(([f, [min, max]]) => [f, { min, max }]));
    const saved = await saveSettings(db, { ...(await currentSettings(db)).settings, bands: { low: expand(bands.low), medium: expand(bands.medium) }, silhouetteWarning }, 'Trial ranges from the private seed');
    const { version: _version, ...preferences } = await getPreferences(db);
    await setPreferences(db, { ...preferences, country: seed.profile.market, currency: seed.profile.currency, styleGoal: seed.profile.styleGoal, usualSize: seed.profile.usualSizes.tops ?? '' });
    return String(saved.number);
  });
  return result;
}
