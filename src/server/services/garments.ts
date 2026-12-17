import type { z } from 'zod';
import type { garment, wash, wear } from '@/contract/v1';
import { categoryField, categoryOf } from '@/domain/categories';
import { garmentInputSchema, washSchema, wearSchema, type GarmentInputData } from '@/domain/schemas';
import { isGarmentField, type Landmark, type Method, type ReferenceGarment, type RegionRatings, type Reliability, type Unit } from '@/engine/types';
import { tidy, toCm } from '@/engine/units';
import { jacketKind } from '@/sizing/model.kinds';
import type { Db } from '../db/db';
import { camel, change, hold, insert, remove, touch } from '../db/rows';
import { Problem, gone } from './problem';

export interface StoredMeasurement { cm: number; originalValue: number; originalUnit: Unit; method: Method; landmark: Landmark; reliability: Reliability; washState: string; source: string }
export type Wear = z.output<typeof wear>;
export type Wash = z.output<typeof wash>;
export interface StoredPhoto { id: string; garmentId: string; caption: string }
/** A garment as it is stored. Photo addresses are added when it is shown, because they run out. */
export type Garment = Omit<z.output<typeof garment>, 'measurements' | 'photos'> & {
  measurements: Record<string, StoredMeasurement>; photos: StoredPhoto[]; sourceOutcomeId: string | null;
};
type Parts<T> = (T & { garmentId: string })[];

async function load(db: Db, id?: string): Promise<Garment[]> {
  const from = async <T>(table: string, order: string) =>
    (await db.query(`select * from ${table}${id ? ` where ${table === 'garments' ? 'id' : 'garment_id'} = $1` : ''} order by ${order}`, id ? [id] : [])).map((r) => camel<T>(r));
  const rows = await from<Garment>('garments', 'overall desc nulls last, seq');
  if (!rows.length) return [];
  const measurements = await from<StoredMeasurement & { garmentId: string; field: string }>('garment_measurements', 'seq');
  const wears = await from<Parts<Wear>[number]>('wears', 'worn_on desc, seq desc');
  const washes = await from<Parts<Wash>[number]>('washes', 'washed_on desc, seq desc');
  const photos = await from<StoredPhoto>('photos', 'seq');
  return rows.map((g) => {
    const own = <T extends { garmentId: string }>(parts: T[]) => parts.filter((p) => p.garmentId === g.id);
    const worn = own(wears).map((w) => ({ id: w.id, createdAt: w.createdAt, wornOn: w.wornOn, ratings: w.ratings, overall: w.overall, movement: w.movement, rideUp: w.rideUp, notes: w.notes }));
    return {
      id: g.id, version: g.version, createdAt: g.createdAt, updatedAt: g.updatedAt, name: g.name, brand: g.brand, reference: g.reference, labelSize: g.labelSize, category: g.category, colour: g.colour, composition: g.composition,
      stretch: g.stretch, cut: g.cut, hemType: g.hemType, washState: g.washState, isReference: g.isReference, isSeed: g.isSeed, overall: g.overall, feedback: g.feedback, notes: g.notes, sourceOutcomeId: g.sourceOutcomeId,
      // The rating recorded with the tee, updated part by part with the latest wear.
      currentFeedback: Object.assign({}, g.feedback, ...[...worn].reverse().map((w) => w.ratings)) as RegionRatings,
      measurements: Object.fromEntries(own(measurements).map((m) => [m.field, { cm: m.cm, originalValue: m.originalValue, originalUnit: m.originalUnit, method: m.method, landmark: m.landmark, reliability: m.reliability, washState: m.washState, source: m.source }])),
      photos: own(photos).map((p) => ({ id: p.id, garmentId: p.garmentId, caption: p.caption })), wears: worn,
      washes: own(washes).map((w) => ({ id: w.id, createdAt: w.createdAt, washedOn: w.washedOn, method: w.method, notes: w.notes })),
    };
  });
}
export const listGarments = (db: Db): Promise<Garment[]> => load(db);
export async function getGarment(db: Db, id: string): Promise<Garment> {
  const [g] = await load(db, id);
  if (!g) throw gone('garment');
  return g;
}

async function writeMeasurements(db: Db, garmentId: string, category: string, given: z.output<typeof garmentInputSchema>['measurements']): Promise<void> {
  checkFields(category, Object.keys(given));
  await db.query('delete from garment_measurements where garment_id = $1', [garmentId]);
  await insert(db, 'garment_measurements', Object.entries(given).map(([field, m]) => ({ garmentId, field, ...m, cm: tidy(toCm(m.originalValue, m.originalUnit)) })));
}
function checkFields(category: string, fields: string[]): void {
  const wrong = fields.find((f) => !categoryField(category, f));
  if (wrong) throw new Problem('invalid', `${wrong} is not a measurement for this category (${categoryOf(category).label}).`);
}

export async function createGarment(db: Db, input: GarmentInputData, more: { isSeed?: boolean; sourceOutcomeId?: string } = {}): Promise<Garment> {
  const { measurements, ...g } = garmentInputSchema.parse(input);
  checkFields(g.category, Object.keys(measurements));
  const [row] = await insert<{ id: string }>(db, 'garments', [{ ...g, ...more }]);
  await writeMeasurements(db, row!.id, g.category, measurements);
  return getGarment(db, row!.id);
}
/** Changes only what is given. Measurements are replaced as a whole when they are given. */
export async function updateGarment(db: Db, id: string, { version, measurements, ...patch }: Partial<z.output<typeof garmentInputSchema>> & { version: number }, view: (g: Garment) => unknown = (g) => g): Promise<Garment> {
  await hold(db, 'garments', id, version, 'garment', async () => view(await getGarment(db, id)));
  const current = await getGarment(db, id);
  const category = patch.category ?? current.category;
  // A tee turned into a polo may hold numbers a polo has no place for. Nothing is thrown away in silence.
  checkFields(category, Object.keys(measurements ?? current.measurements));
  await change(db, 'garments', id, patch);
  if (measurements) await writeMeasurements(db, id, category, measurements);
  return getGarment(db, id);
}
export const removeGarment = (db: Db, id: string): Promise<void> => remove(db, 'garments', id, 'garment');

export function toReference(g: Garment): ReferenceGarment {
  const measurements: ReferenceGarment['measurements'] = {};
  for (const [field, m] of Object.entries(g.measurements)) {
    if (isGarmentField(field)) measurements[field] = { cm: m.cm, method: m.method, landmark: m.landmark, reliability: m.reliability };
  }
  return {
    id: g.id, label: g.brand ? `${g.brand} ${g.name}` : g.name, category: g.category, stretch: g.stretch, cut: g.cut, hemType: g.hemType, composition: g.composition,
    measurements, conflicts: [], feedback: g.currentFeedback, overall: g.overall, ...(jacketKind(g.category, g.name) ? { kind: jacketKind(g.category, g.name) } : {}),
  };
}

// Wear and wash -----------------------------------------------------------------
async function log(db: Db, table: 'wears' | 'washes', garmentId: string, entry: object): Promise<Garment> {
  if (!(await touch(db, 'garments', garmentId)).length) throw gone('garment');
  await insert(db, table, [{ garmentId, ...entry }]);
  return getGarment(db, garmentId);
}
export const logWear = (db: Db, garmentId: string, input: z.input<typeof wearSchema>): Promise<Garment> => log(db, 'wears', garmentId, wearSchema.parse(input));
export const logWash = (db: Db, garmentId: string, input: z.input<typeof washSchema>): Promise<Garment> => log(db, 'washes', garmentId, washSchema.parse(input));
