import type { z } from 'zod';
import type { Outcome, outcomeReport } from '@/contract/v1';
import { outcomeSchema, type OutcomeInput } from '@/domain/schemas';
import { reviewPrediction, type RegionReview } from '@/engine/feedback';
import { REGION_LABELS } from '@/engine/settings';
import type { RegionRatings } from '@/engine/types';
import type { Db } from '../db/db';
import { camel, change, insert, remove } from '../db/rows';
import { createGarment, getGarment, type Garment } from './garments';
import { getPredictions, latestPrediction, predict, stillCurrent, type Prediction } from './predictions';
import { gone } from './problem';
import { findProduct } from './products';

interface Row {
  id: string; createdAt: string; predictionId: string; productId: string; productTitle: string; size: string; colour: string; garmentId: string | null; decision: Outcome['decision']; happenedOn: string;
  ratings: RegionRatings; overall: number | null; movement: string; rideUp: number | null; notes: string;
  /** False when the prediction was only made at the moment of logging. Those never judge the engine. */
  predictedFirst: boolean;
}
export type LoggedOutcome = Row & { prediction: Prediction; review: RegionReview[] };

async function load(db: Db, id?: string): Promise<LoggedOutcome[]> {
  const rows = (await db.query(`select * from outcomes ${id ? 'where id = $1' : ''} order by happened_on desc, seq desc`, id ? [id] : [])).map((r) => camel<Row>(r));
  const predictions = await getPredictions(db, rows.map((r) => r.predictionId));
  return rows.map((r) => {
    const prediction = predictions.get(r.predictionId)!;
    return { ...r, colour: r.colour || prediction.colour, prediction, review: reviewPrediction(prediction.result, r.ratings) };
  });
}
export const listOutcomes = (db: Db): Promise<LoggedOutcome[]> => load(db);
export async function getOutcome(db: Db, id: string): Promise<LoggedOutcome> {
  const [o] = await load(db, id);
  if (!o) throw gone('log entry');
  return o;
}
export const outcomeView = (o: LoggedOutcome): Outcome => ({
  id: o.id, createdAt: o.createdAt, productId: o.productId, productTitle: o.productTitle, size: o.size, colour: o.colour, decision: o.decision, happenedOn: o.happenedOn, ratings: o.ratings, overall: o.overall,
  movement: o.movement, rideUp: o.rideUp, notes: o.notes, garmentId: o.garmentId, predictedFirst: o.predictedFirst, verdict: o.prediction.result.verdict,
  review: o.review.map((r) => ({ region: r.region, label: REGION_LABELS[r.region], predicted: r.predicted, felt: o.ratings[r.region]!, agrees: r.agrees })),
});

export async function logOutcome(db: Db, input: OutcomeInput): Promise<LoggedOutcome> {
  const o = outcomeSchema.parse(input);
  const latest = await latestPrediction(db, o.productId, o.size);
  // A prediction made from other numbers than the page shows now is not the one being tested.
  const earlier = latest && (await stillCurrent(db, latest)) ? latest : null;
  const prediction = earlier ?? (await predict(db, o.productId, o.size, o.colour));
  // One created by an earlier log entry was never made ahead of wearing the tee.
  const madeWhileLogging = !!earlier && (await db.query('select 1 from outcomes where prediction_id = $1 and not predicted_first limit 1', [earlier.id])).length > 0;
  const [row] = await insert<{ id: string }>(db, 'outcomes', [{ ...o, predictionId: prediction.id, productTitle: prediction.productTitle, predictedFirst: !!earlier && !madeWhileLogging }]);
  return getOutcome(db, row!.id);
}
export const removeOutcome = (db: Db, id: string): Promise<void> => remove(db, 'outcomes', id, 'log entry');

/** Turns a kept tee into an owned reference with the numbers the prediction used. Safe to repeat. */
export async function addToWardrobe(db: Db, outcomeId: string): Promise<Garment> {
  await db.query('select 1 from outcomes where id = $1 for update', [outcomeId]);
  const o = await getOutcome(db, outcomeId);
  if (o.garmentId) return getGarment(db, o.garmentId);
  const { garment } = o.prediction.input;
  const product = await findProduct(db, o.productId);
  const g = await createGarment(db, {
    name: product?.title ?? o.productTitle, brand: product?.brand ?? '', reference: product?.reference ?? '', labelSize: o.size, category: product?.category ?? (garment.category as Garment['category']), colour: o.colour,
    composition: garment.composition ?? '', stretch: garment.stretch, cut: garment.cut, hemType: garment.hemType, overall: o.overall, feedback: o.ratings, notes: o.notes,
    measurements: Object.fromEntries(Object.entries(garment.measurements).filter(([f]) => !garment.conflicts.includes(f as never)).map(([f, m]) => [f, {
      originalValue: m.cm, originalUnit: 'cm' as const, method: m.method, landmark: m.landmark, reliability: m.reliability, source: 'From the product when you bought it. Measure it yourself to confirm.',
    }])),
  }, { sourceOutcomeId: outcomeId });
  await change(db, 'outcomes', outcomeId, { garmentId: g.id });
  return g;
}

/** Counts only tees that were predicted before they were worn. The starting tees are never included. */
export function reportOn(outcomes: LoggedOutcome[]): z.output<typeof outcomeReport> {
  // Several entries about one tee are one test. The newest entry that mentions a part speaks for it.
  const tees = new Map<string, LoggedOutcome[]>();
  for (const o of outcomes.filter((x) => x.predictedFirst)) tees.set(`${o.productId}/${o.size}`, [...(tees.get(`${o.productId}/${o.size}`) ?? []), o]);
  const unseen = [...tees.values()].map((entries) => ({
    verdict: entries.at(-1)!.prediction.result.verdict, decision: entries[0]!.decision,
    review: [...new Map(entries.flatMap((o) => o.review).reverse().map((r) => [r.region, r])).values()],
  }));
  const reviews = unseen.flatMap((o) => o.review);
  return {
    unseen: unseen.length, regionsChecked: reviews.length, regionsAgreed: reviews.filter((r) => r.agrees).length,
    byVerdict: [...new Set(unseen.map((o) => o.verdict))].map((verdict) => {
      const group = unseen.filter((o) => o.verdict === verdict);
      return { verdict, tees: group.length, kept: group.filter((o) => o.decision === 'kept').length, returned: group.filter((o) => o.decision === 'returned').length };
    }),
  };
}
export const outcomeReportOf = async (db: Db) => reportOn(await listOutcomes(db));
