import type { LabelBody } from '@/domain/labelSize';
import { evaluateSize } from '@/engine/evaluate';
import { ENGINE_VERSION } from '@/engine/settings';
import type { EngineContext, GarmentInput, SizeEvaluation } from '@/engine/types';
import type { Db } from '../db/db';
import { camel, insert } from '../db/rows';
import { listBodies } from './body';
import { listGarments, toReference, type Garment } from './garments';
import { Problem } from './problem';
import { findProduct, getProduct, sizeInput } from './products';
import { currentSettings, getPreferences } from './settings';

export interface Prediction {
  id: string; productId: string; productTitle: string; size: string; colour: string; engineVersion: string; settingsVersion: number; createdAt: string;
  /** Everything the engine saw, so the result can be explained or repeated later. */
  input: { garment: GarmentInput; context: EngineContext };
  result: SizeEvaluation;
}

/** What the engine knows about the owner, read once for a whole list. */
export interface Scoring extends EngineContext { garments: Garment[]; usualSize: string; /** For the labels of garments that are not scored. The engine never sees it. */ labelBody: LabelBody }
export async function scoring(db: Db): Promise<Scoring> {
  const preferences = await getPreferences(db);
  const garments = await listGarments(db);
  const { fullChest = null, trouserWaist = null, neck = null } = (await listBodies(db))[0]?.data.values ?? {};
  return {
    references: garments.filter((g) => g.isReference).map(toReference),
    body: { fullChestCm: fullChest }, labelBody: { chestCm: fullChest, trouserWaistCm: trouserWaist, neckCm: neck },
    settings: (await currentSettings(db)).settings, unit: preferences.unit, preferredHem: preferences.hem, garments, usualSize: preferences.usualSize,
  };
}

export async function getPredictions(db: Db, ids: string[]): Promise<Map<string, Prediction>> {
  const rows = ids.length ? await db.query('select * from predictions where id = any($1::uuid[])', [ids]) : [];
  return new Map(rows.map((r) => camel<Prediction>(r)).map((p) => [p.id, p]));
}
export const getPrediction = async (db: Db, id: string): Promise<Prediction | null> => (await getPredictions(db, [id])).get(id) ?? null;
export async function latestPrediction(db: Db, productId: string, size: string): Promise<Prediction | null> {
  const [row] = await db.query('select * from predictions where product_id = $1 and size = $2 order by seq desc limit 1', [productId, size]);
  return row ? camel<Prediction>(row) : null;
}

/** The same facts always give the same text. The database may hand back keys in another order. */
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/** True when the tee still has the numbers and details this prediction was made from. */
export async function stillCurrent(db: Db, p: Prediction): Promise<boolean> {
  const product = await findProduct(db, p.productId);
  if (!product || !product.sizes.includes(p.size)) return true;
  const facts = (g: GarmentInput) => canonical({ ...g, conflicts: [...g.conflicts].sort() });
  return facts(sizeInput(product, p.size)) === facts(p.input.garment);
}

export const titleOf = (p: { brand: string; title: string }): string => (p.brand && !p.title.toLowerCase().includes(p.brand.toLowerCase()) ? `${p.brand} ${p.title}` : p.title);

/** Freezes the current result. A database trigger refuses any later change. */
export async function predict(db: Db, productId: string, size: string, colour = ''): Promise<Prediction> {
  const product = await getProduct(db, productId);
  if (!product.sizes.includes(size)) throw new Problem('invalid', `Size ${size} is not listed for this product.`);
  const { garments: _garments, usualSize: _usual, labelBody: _label, ...context } = await scoring(db);
  const garment = sizeInput(product, size);
  const [row] = await insert<Prediction>(db, 'predictions', [{
    productId, productTitle: titleOf(product), size, colour, engineVersion: ENGINE_VERSION, settingsVersion: (await currentSettings(db)).number, input: { garment, context }, result: evaluateSize(garment, context),
  }]);
  return row!;
}
