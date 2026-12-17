import { PART_LABELS } from './settings';
import type { GarmentField, JudgedField, TargetFrom, Unit } from './types';
import { formatLength, formatNumber, fromCm, tidy, toCm } from './units';

/** How a part is called inside a sentence, and whether it is long or wide. */
const PARTS: Partial<Record<GarmentField, { its: string; where: string; long?: true }>> = {
  shoulder: { its: 'shoulder', where: 'in the shoulders' }, chest: { its: 'chest', where: 'in the chest' }, waist: { its: 'midsection', where: 'in the midsection' }, hem: { its: 'hem', where: 'at the hem' },
  frontLength: { its: 'body', where: 'in the body', long: true }, backLength: { its: 'body', where: 'in the body', long: true }, sleeveLength: { its: 'sleeve', where: 'in the sleeves', long: true },
  sleeveOpening: { its: 'sleeve opening', where: 'at the sleeve opening' }, collar: { its: 'collar', where: 'at the collar' }, neck: { its: 'collar', where: 'at the collar' },
  trouserWaistband: { its: 'waistband', where: 'in the waist' }, hip: { its: 'hip', where: 'in the hip' }, thigh: { its: 'thigh', where: 'in the thigh' }, frontRise: { its: 'rise', where: 'in the rise', long: true }, inseam: { its: 'inseam', where: 'in the leg', long: true },
};
const part = (field: GarmentField) => PARTS[field] ?? { its: PART_LABELS[field].toLowerCase(), where: `at the ${PART_LABELS[field].toLowerCase()}` };

/** `X-Large` is XL and `WAIST US 33` is 33: shops write the same size in many ways. */
export function sizeName(label: string): string {
  const said = label.trim().replace(/^waist\s+(?:us\s+)?(?=\d)/i, '');
  const m = /^(?:(\d)x|(x*))[\s-]*(small|medium|large)$/i.exec(said);
  return m ? `${m[1] ? `${m[1]}X` : m[2]!.toUpperCase()}${m[3]![0]!.toUpperCase()}` : said;
}
const SIZES: Record<string, string> = { XS: 'an extra small', S: 'a small', M: 'a medium', L: 'a large', XL: 'an extra large' };
export const aSize = (label: string): string => SIZES[sizeName(label).toUpperCase()] ?? `size ${sizeName(label)}`;
const start = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;

export const list = (items: string[]): string => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
export const named = (fields: readonly GarmentField[]): string => list(fields.map((f) => PART_LABELS[f].toLowerCase()));

/** An estimate is said in round numbers. A decimal would promise more than is known. */
const round = (cm: number, unit: Unit, step: { cm: number; in: number }): number => toCm(Math.round(fromCm(cm, unit) / step[unit]) * step[unit], unit);
const rounded = (cm: number, unit: Unit, step: { cm: number; in: number }): string => `${formatNumber(round(cm, unit, step), unit)} ${unit}`;
const LENGTH = { cm: 1, in: 0.5 };
const DIFFERENCE = { cm: 0.5, in: 0.25 };
/** Less than this is the same size in other words. */
const WORTH_SAYING_CM = 0.75;

/** What a range is made of decides what may be said about it. A body says nothing about taste. */
const THAN: Record<TargetFrom, string> = { trial_ranges: 'you like', wardrobe: 'you like', tees: 'you like', body: 'is usual for your build', usual_size: 'is usual for the size you take' };
const isEstimate = (f: JudgedField): boolean => f.from !== 'measured';
/** How much of its width is there for the look, because the piece is cut wide on purpose. */
const lookCm = (f: JudgedField): number => (f.target.forLookCm ? Math.max(0, f.cm - f.target.max + f.target.forLookCm) : 0);

/** `A medium should be about 2 cm wider in the chest than you like.` Only a number from the piece itself says `is`. */
export function deviation(f: JudgedField, label: string, unit: Unit): string {
  const { where, long } = part(f.field);
  if (f.direction === 'above' && f.target.forLookCm) return `Even for a wide cut, ${aSize(label)} ${isEstimate(f) ? `should be about ${rounded(f.distanceCm, unit, DIFFERENCE)}` : `is ${formatLength(f.distanceCm, unit)}`} too wide ${where}.`;
  const word = f.direction === 'above' ? (long ? 'longer' : 'wider') : long ? 'shorter' : 'narrower';
  const by = isEstimate(f) ? `should be about ${rounded(f.distanceCm, unit, DIFFERENCE)}` : `is ${formatLength(f.distanceCm, unit)}`;
  return `${start(aSize(label))} ${by} ${word} ${where} than ${THAN[f.target.from]}.`;
}
/** `why` may start like a sentence of its own. Only a name keeps its capital. */
export const source = (why: string): string => {
  if (!why.trim()) return '';
  const said = why.trim().replace(/\.$/, '').replace(/^(?:What|With|The|Its|Measured|Worked out)\b/, (w) => w.toLowerCase());
  return /^(?:worked|with|measured)\b/.test(said) ? `, ${said}` : `, from ${said}`;
};
/** `Its chest should be about 54 cm, from Sunspel's size chart.` */
export function statement(f: JudgedField, unit: Unit): string {
  const { its, long } = part(f.field);
  const size = long ? 'long' : 'wide';
  if (isEstimate(f)) return `Its ${its} should be about ${rounded(f.cm, unit, LENGTH)}${source(f.why)}.`;
  return `Its ${its} is ${formatLength(f.cm, unit)} ${size}${f.direction === 'within' && !lookCm(f) ? (f.target.from === 'body' || f.target.from === 'usual_size' ? ', which is right for your build' : ', inside the range you like') : ''}.`;
}

/** `It is cut wide on purpose, about 4 cm more in the chest than you like.` Null where this size is no wider than others. */
export function wideOnPurpose(fields: JudgedField[], weights: Partial<Record<GarmentField, number>>, unit: Unit): string | null {
  const loose = fields.filter((f) => f.direction === 'within' && lookCm(f) >= WORTH_SAYING_CM);
  if (!loose.length) return null;
  const f = loose.find((x) => x.field === 'chest') ?? loose.reduce((a, x) => ((weights[x.field] ?? 0) > (weights[a.field] ?? 0) ? x : a));
  return `It is cut wide on purpose, ${isEstimate(f) ? `about ${rounded(lookCm(f), unit, DIFFERENCE)}` : formatLength(tidy(lookCm(f)), unit)} more ${part(f.field).where} than ${THAN[f.target.from]}.`;
}

/** How much a part takes away from the answer, for putting the worst first. */
export const harm = (f: JudgedField, weight: number): number => -weight * Math.log(Math.max(0.005, f.fits));
/** The parts that are worth a sentence because they lie outside the range, the worst first. */
export const outside = (fields: JudgedField[], weights: Partial<Record<GarmentField, number>>): JudgedField[] =>
  fields.filter((f) => f.distanceCm >= WORTH_SAYING_CM).sort((a, b) => harm(b, weights[b.field] ?? 10) - harm(a, weights[a.field] ?? 10));

/** From these chances on, the first reason starts with the answer itself. */
export const LIKELY = 0.6;
export const MAYBE = 0.4;
export const opening = (likelihood: number): string => (likelihood >= LIKELY ? 'Likely fits.' : likelihood >= MAYBE ? 'May fit.' : '');

const NOUNS: Record<string, [one: string, many: string]> = {
  tshirt: ['tee', 'tees'], polo: ['polo', 'polos'], shirt: ['shirt', 'shirts'], knitwear: ['sweater', 'sweaters'], jacket: ['jacket', 'jackets'], trousers: ['pair of pants', 'pants'], jeans: ['pair of jeans', 'jeans'], shorts: ['pair of shorts', 'shorts'],
};
export const oneOf = (category: string): string => (NOUNS[category] ?? ['piece'])[0]!;
export const manyOf = (category: string): string => (NOUNS[category] ?? ['', 'pieces'])[1]!;
