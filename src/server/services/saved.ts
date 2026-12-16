import type { z } from 'zod';
import type { SavedItem, savedInput } from '@/contract/v1';
import type { Db } from '../db/db';
import { camel, change, hold, insert, remove } from '../db/rows';
import { isStale, stockOf, summaryView } from './analysis';
import { getPrediction, getPredictions, predict, scoring, stillCurrent, type Prediction } from './predictions';
import { Problem, gone } from './problem';
import { getProduct, listProducts, sizeName, type Product } from './products';

interface Row { id: string; version: number; createdAt: string; updatedAt: string; productId: string; size: string; colour: string; predictionId: string; note: string }
const rows = async (db: Db, where = '', params: unknown[] = []): Promise<Row[]> => (await db.query(`select * from saved_items ${where} order by seq desc`, params)).map((r) => camel<Row>(r));

/**
 * Gives saved sizes a new frozen prediction after their numbers changed. Earlier predictions are kept.
 * Doing this when the numbers arrive, not when you log, is what makes it a prediction.
 */
export async function refreshSaved(db: Db, productId: string): Promise<void> {
  for (const s of await rows(db, 'where product_id = $1', [productId])) {
    const old = await getPrediction(db, s.predictionId);
    if (old && (await stillCurrent(db, old))) continue;
    await change(db, 'saved_items', s.id, { predictionId: (await predict(db, productId, s.size, s.colour)).id });
  }
}

/** The price and stock of the saved color and size. Without a color, the best of what is offered in that size. */
function offerOf(p: Product, s: Row): SavedItem['offer'] {
  const fits = p.variants.filter((v) => (!v.size || sizeName(v) === s.size || v.size === s.size) && (!s.colour || !v.colour || v.colour.toLowerCase() === s.colour.toLowerCase()));
  if (!fits.length) return null;
  const open = fits.filter((v) => v.availability === 'in_stock');
  const best = (open.length ? open : fits).reduce((a, b) => ((b.price ?? Infinity) < (a.price ?? Infinity) ? b : a));
  return { price: best.price, currency: best.currency || p.currency, availability: stockOf(fits, p.sold).availability, checkedAt: p.fetchedAt, stale: isStale(p.fetchedAt), url: best.sourceUrl || p.canonicalUrl || '' };
}
async function views(db: Db, list: Row[]): Promise<SavedItem[]> {
  if (!list.length) return [];
  const [ctx, predictions, products] = [await scoring(db), await getPredictions(db, list.map((s) => s.predictionId)), await listProducts(db)];
  return list.flatMap((s) => {
    const p = products.find((x) => x.id === s.productId);
    const { result, createdAt } = predictions.get(s.predictionId) as Prediction;
    return p ? [{
      id: s.id, version: s.version, createdAt: s.createdAt, updatedAt: s.updatedAt, product: summaryView(p, ctx), size: s.size, colour: s.colour, note: s.note,
      verdict: result.verdict, sentence: result.verdict === 'strong' ? result.compromise : result.verdictReasons[0] ?? result.summary, predictedAt: createdAt, offer: offerOf(p, s),
    }] : [];
  });
}
export const listSaved = async (db: Db): Promise<SavedItem[]> => views(db, await rows(db));
export async function getSaved(db: Db, id: string): Promise<SavedItem> {
  const [view] = await views(db, await rows(db, 'where id = $1', [id]));
  if (!view) throw gone('saved item');
  return view;
}

/** Saves a size and freezes its prediction. Saving the same color and size again keeps the first entry. */
export async function saveItem(db: Db, input: z.output<typeof savedInput>): Promise<SavedItem> {
  // Two devices saving at once wait here for each other.
  await db.query('select 1 from products where id = $1 for update', [input.productId]);
  const [existing] = await rows(db, 'where product_id = $1 and size = $2 and colour = $3', [input.productId, input.size, input.colour]);
  if (existing) {
    await refreshSaved(db, input.productId);
    return getSaved(db, existing.id);
  }
  const prediction = await predict(db, input.productId, input.size, input.colour);
  const [row] = await insert<{ id: string }>(db, 'saved_items', [{ ...input, predictionId: prediction.id }]);
  return getSaved(db, row!.id);
}
export async function updateSaved(db: Db, id: string, { version, ...patch }: { version: number; note?: string; size?: string; colour?: string }): Promise<SavedItem> {
  await hold(db, 'saved_items', id, version, 'saved item', () => getSaved(db, id));
  const s = (await rows(db, 'where id = $1', [id]))[0]!;
  const [size, colour] = [patch.size ?? s.size, patch.colour ?? s.colour];
  if (size === s.size && colour === s.colour) {
    await change(db, 'saved_items', id, { note: patch.note });
    return getSaved(db, id);
  }
  if ((await rows(db, 'where product_id = $1 and size = $2 and colour = $3', [s.productId, size, colour])).length) throw new Problem('invalid', 'You already saved this color and size.');
  await getProduct(db, s.productId);
  await change(db, 'saved_items', id, { ...patch, predictionId: (await predict(db, s.productId, size, colour)).id });
  return getSaved(db, id);
}
export const removeSaved = (db: Db, id: string): Promise<void> => remove(db, 'saved_items', id, 'saved item');
