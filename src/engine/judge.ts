import { hasOtherSleeves, isComparable, isLongSleeved } from './score';
import { TOLERANCE, vitalFields, weightsOf } from './settings';
import { roomField, type Targets } from './target';
import type { Direction, EngineSettings, GarmentField, GarmentInput, JudgedField, Measurement } from './types';
import { tidy } from './units';

/** The area under the bell curve to the left of `z`. Abramowitz and Stegun 7.1.26, good to seven digits. */
export function below(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const tail = 0.5 * t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return z < 0 ? tail : 1 - tail;
}

// What is known about the piece -----------------------------------------------------------
/** The error of a number from the piece itself, in centimeters flat. A shop measures less carefully than an owner does. */
function tapeError(m: Measurement): number {
  const by = m.reliability === 'owner_measured' ? 0.4 : m.reliability === 'retailer_product' ? 0.6 : 0.9;
  return by + (m.landmark === 'unknown' ? 0.4 : 0) + (m.method === 'unstated' ? 0.5 : 0);
}
/** The error of a brand-wide chart of garments, which is not about this piece. */
const BRAND_CHART = 1.6;
type Known = Pick<JudgedField, 'cm' | 'sd' | 'from' | 'why'>;

/** Measured on this piece, at the same points, with nobody disagreeing. */
export const isMeasured = (g: GarmentInput, field: GarmentField): boolean => isComparable(g, field) && g.measurements[field]!.reliability !== 'retailer_generic';

/** The best number there is for one part: the measured one, or else the surest estimate. */
export function knownAt(g: GarmentInput, field: GarmentField): Known | null {
  const m = g.measurements[field];
  if (m && isMeasured(g, field)) return { cm: m.cm, sd: tapeError(m), from: 'measured', why: '' };
  const guess = g.expected?.[field];
  const estimate: Known | null = guess && guess.cm > 0 && guess.sd >= 0 ? { cm: guess.cm, sd: Math.max(0.3, guess.sd), from: guess.from, why: guess.why } : null;
  if (m && isComparable(g, field) && (!estimate || estimate.sd > BRAND_CHART)) return { cm: m.cm, sd: BRAND_CHART, from: 'garment_chart', why: 'the brand’s size chart' };
  return estimate;
}

/** One part that this kind of garment is judged by, what it counts for, and what is known of it. */
export interface Part { field: GarmentField; weight: number; /** The garment has to fit here. */ vital: boolean; known: Known | null; /** Judged where it is known, but nobody misses it: it counts neither as measured nor as missing. */ aside?: true }
/**
 * Everything the answer looks at. A length that was only taken at the back stands in for the one at the front.
 * The opening of a long sleeve is a cuff, which is another thing. The shoulder of a raglan is nowhere.
 * Shops take the neck opening of a tee between other points than the ranges do and do not say so, so a collar only counts where this piece was measured.
 */
export function partsOfPiece(g: GarmentInput, settings: EngineSettings): Part[] {
  const weights = weightsOf(g.category, settings);
  const vital = vitalFields(g.category);
  const long = isLongSleeved(g);
  const other = hasOtherSleeves(g, settings);
  const parts: Part[] = [];
  for (const key in weights) {
    let field = key as GarmentField;
    const weight = weights[field]!;
    if (!weight || (long && field === 'sleeveOpening') || (g.cut === 'unusual' && field === 'shoulder')) continue;
    let known = knownAt(g, field);
    if (field === 'collar' && known && known.from !== 'measured') continue;
    if (other && field === 'sleeveLength') {
      if (known) parts.push({ field, weight, vital: false, known, aside: true });
      continue;
    }
    if (!known && field === 'frontLength') {
      known = knownAt(g, 'backLength');
      if (known) field = 'backLength';
    }
    parts.push({ field, weight, vital: vital.includes(field), known });
  }
  return parts;
}

// The chance that it fits -----------------------------------------------------------------
/** The chance given to a part that nobody knows anything about, when the rest fits. Less where a garment has to fit. */
const UNKNOWN = { vital: 0.5, other: 0.7 };
/** How much one part alone can spoil. A wrong chest spoils everything, a wrong hem a third. */
const SPOILS = { vital: 1, other: 0.3 };
/** Nothing is ever certain, and one hopeless part should not hide how the others do. */
const LEAST = 0.005;

export interface Judged { fields: JudgedField[]; /** Null when not one part can be held against the person. */ likelihood: number | null; /** How far the parts lie outside their ranges together. It only tells apart sizes that are all hopeless. */ far: number }

/** The least and the most that still passes: the range with an allowance on either side. */
function allowed(field: GarmentField, target: JudgedField['target']): [least: number, most: number] {
  const give = TOLERANCE[field]!;
  // The allowance above is never more than the one below and the range together. So the best width lies inside the range, and beyond it wider is never likelier.
  return [target.min - give.below, target.max + Math.min(give.above, give.below + target.max - target.min)];
}
function judgeField(field: GarmentField, known: Known, target: JudgedField['target']): JudgedField {
  const [least, most] = allowed(field, target);
  const sd = Math.hypot(known.sd, target.sd);
  const tooSmall = below((least - known.cm) / sd);
  const tooLarge = below((known.cm - most) / sd);
  const distanceCm = tidy(Math.max(target.min - known.cm, known.cm - target.max, 0));
  const direction: Direction = distanceCm === 0 ? 'within' : known.cm < target.min ? 'below' : 'above';
  return { field, cm: known.cm, sd: known.sd, from: known.from, why: known.why, target, direction, distanceCm, fits: Math.max(0, 1 - tooSmall - tooLarge), tooSmall, tooLarge };
}

/**
 * What one part does to the chance of the whole. An estimate can be so vague that even in the middle of the range it would count less than knowing nothing.
 * So it is set against the best that an estimate this vague can do, and that best counts at least as much as an unknown part. Far outside it still counts against the piece.
 */
function chanceAt(f: JudgedField, unknown: number): number {
  if (f.from === 'measured') return Math.max(LEAST, f.fits);
  const [least, most] = allowed(f.field, f.target);
  const best = Math.max(1e-6, 1 - 2 * below((least - most) / 2 / Math.hypot(f.sd, f.target.sd)));
  return Math.max(LEAST, Math.min(1, f.fits / best) * Math.max(best, unknown));
}

/**
 * Holds every known part against its range, each with its error. A wide error gives a middling chance and never a sharp one.
 * The chance for the whole is half the weighted average and half the weakest part, because the parts of one garment go wrong together more often than apart.
 * Growing further outside a range can only lower it. `only` narrows the parts to those that every size shares.
 */
export function judge(g: GarmentInput, parts: Part[], targets: Targets, only?: ReadonlySet<GarmentField>): Judged {
  const fields: JudgedField[] = [];
  const long = isLongSleeved(g);
  let [sum, weights, weakest, far] = [0, 0, 0, 0];
  for (const { field, weight, vital, known: all } of parts) {
    const known = only && !only.has(field) ? null : all;
    const target = targets[roomField(field, long)] ?? (!known && field === 'sleeveLength' ? targets.longSleeve : undefined);
    // Where nobody can say what would fit, a part says nothing. Only where the garment has to fit is that a doubt.
    if (!target && !vital) continue;
    let chance = vital ? UNKNOWN.vital : UNKNOWN.other;
    if (known && target) {
      const judged = judgeField(field, known, target);
      fields.push(judged);
      chance = chanceAt(judged, chance);
      far += weight * judged.distanceCm;
    }
    const log = Math.log(chance);
    sum += weight * log;
    weights += weight;
    weakest = Math.min(weakest, (vital ? SPOILS.vital : SPOILS.other) * log);
  }
  return { fields, likelihood: fields.length ? Math.exp((sum / weights + weakest) / 2) : null, far };
}
