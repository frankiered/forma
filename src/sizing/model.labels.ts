import type { CategoryId } from '@/domain/categories';
import { readSize } from '@/server/search/size';

/**
 * What a size label says about the body it is cut for, as one number: the chest all the way around for anything worn on top, the trouser waist for the rest.
 * Letters get their number from the charts (`labels` in `model.generated.ts`). Here is only how a label is read.
 */
export type Scale = 'letter' | 'us' | 'eu' | 'neck' | 'number';
export interface Label {
  scale: Scale;
  /** The same for every way to write this size: `M`, `eu 48`, `us 32`, `neck 39`. A chart is looked up by it. */
  key: string;
  /** `M` or `2XL` for a letter. For two letters such as `S/M`, both. */
  letters: string[];
  /** The body in cm, where the label is a number. Null for a letter. */
  cm: number | null;
  /** How far off the reading itself can be, over what the same label means from brand to brand. */
  unsure: number;
  /** The collar, when that is what the label is. */
  neckCm: number | null;
  /** The inseam of `32x30`, or the sleeve from the center of the back of `15.5/34`. */
  secondCm: number | null;
  length: 'short' | 'long' | 'tall' | null;
}

const INCH = 2.54;
const LEGS: readonly string[] = ['trousers', 'jeans', 'shorts'];
export const onLegs = (category: string): boolean => LEGS.includes(category);
export const LETTERS = ['3XS', '2XS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL'] as const;
const letterOf = (text: string): string | null => {
  const t = text.trim().toUpperCase().replace(/^(\d)X$/, '$1XL').replace(/^X3L$/, '3XL').replace(/^XLARGE$/, 'XL').replace(/^XSMALL$/, 'XS');
  const read = readSize(t).size.replace(/^(\d)X-?LARGE$/, '$1XL').replace(/^XX([SL])$/, '2X$1').replace(/^XXX([SL])$/, '3X$1').replace(/^1X([SL])$/, 'X$1');
  return (LETTERS as readonly string[]).includes(read) ? read : null;
};
/** Designers who count 1, 2, 3 instead of S, M, L. Where they start differs, so this is far less sure than a letter. */
const COUNTED = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
/** A collar belongs to a chest. Assumed for a regular shirt: 39.5 cm goes with a chest of 100 cm, and 1 cm more with 3 cm more. */
const chestOfNeck = (neck: number): number => 100 + (neck - 39.5) * 3;
export const neckOfChest = (chest: number): number => 39.5 + (chest - 100) / 3;

/** 15.5 in and 39 cm are the same collar, so half centimeters are close enough. */
const collarKey = (cm: number): string => `neck ${Math.round(cm)}`;
const plain: Label = { scale: 'letter', key: '', letters: [], cm: null, unsure: 0, neckCm: null, secondCm: null, length: null };

/** Nobody says these of a grown person's size. Beside a letter they would make it look like one: `Boys L`, `O/S`. */
const NO_SIZE = /\b(?:boys?|girls?|kids?|child(?:ren)?|youth|junior|toddler|infant|baby|years?|yrs?|months?)\b|^\s*(?:o\s?\/\s?s|os|one[ -]?size)\b/i;
/** Beside 38, a collar has 39 and a chest has 40. */
const inTwos = (numbers: number[]): boolean => new Set(numbers).size >= 3 && numbers.every((n) => n % 2 === 0);
/** How the numbers of one piece are meant. 46 alone can be an Italian or an American size, beside 52 it can only be Italian. */
interface Meaning { scale: 'us' | 'eu' | 'neck' | 'number'; inches: boolean; unsure: number; french?: true }
function meaningOf(category: CategoryId, numbers: number[], system: string | null, american: boolean): Meaning | null {
  if (!numbers.length) return null;
  const [low, high] = [Math.min(...numbers), Math.max(...numbers)];
  const sure = (scale: Meaning['scale'], unsure = 0, inches = scale === 'us'): Meaning => ({ scale, inches, unsure });
  if (system === 'JP') return sure('number', 5);
  if (high <= 12) return sure('number', 6);
  if (onLegs(category)) {
    if (system === 'US' || system === 'UK') return sure('us');
    // French trousers are the waist in inches and twelve (AMIRI, Moncler, Versace). Sandro sells such sizes from 36 to 46 and does not say so.
    if (system === 'FR') return { ...sure('eu'), french: true };
    if (!system && low >= 36 && low < 42 && high >= 44 && high <= 48 && inTwos(numbers)) return { ...sure('eu', 5), french: true };
    if (system) return sure('eu');
    // Runs in inches end at 54 (Carhartt), also where they begin at 36.
    if (low < 42) return sure(low >= 36 && high >= 58 ? 'eu' : 'us');
    return high >= 46 ? sure('eu', low === high && low < 50 ? 8 : 0) : sure('us', 8);
  }
  // No chest is as small as 41 x 2, so EU 38 on a shirt is its collar.
  if (category === 'shirt' && system && !['US', 'UK'].includes(system) && low < 42 && high < 48) return sure('neck');
  if (category === 'shirt' && !american && !system && (low < 44 || low % 2 === 1) && low < 48 && high < 52) return low < 20 ? sure('neck', 0, true) : sure('neck');
  if (low < 30) return null;
  if (american || system === 'US' || system === 'UK') return sure('us');
  if (system) return sure('eu');
  // Nobody sells an American 54 here, and a run from 42 to 48 or more has no American 38 or 40 in it.
  if (high >= 54 || (low >= 42 && high >= 48 && low < high)) return sure('eu');
  return low < 44 ? sure('us', low >= 42 ? 8 : 0) : sure('eu', low === high && high <= 48 ? 8 : 0);
}

/** Reads all labels of one piece together. A label that says nothing gives null. */
export function readLabels(category: CategoryId, sizes: string[]): Map<string, Label | null> {
  const parts = sizes.map((size) => {
    const tidy = size.trim().replace(/\((?:US|EU|UK|IT).*\)$/i, '').trim();
    // `46/36` is the European and the American size of the same jacket, `48/32` of the same trousers.
    const both = /^(\d{2})\s?\/\s?(\d{2})$/.exec(tidy);
    const gap = both ? Number(both[1]) - Number(both[2]) : 0;
    const twin = both && Number(both[1]) >= 42 && gap === (onLegs(category) ? 16 : 10) ? `EU ${both[1]}` : tidy;
    const collar = category === 'shirt' ? /^(\d{2}(?:\.\d+)?)\s*[/-]\s*(\d{2}(?:\.\d+)?)/.exec(twin.replace(/ 1\/2/g, '.5').replace(/ 3\/4/g, '.75')) : null;
    const read = readSize(twin);
    const number = /^\d{1,2}(?:\.\d+)?$/.test(read.size) ? Number(read.size) : null;
    return { size, text: twin, read, collar: collar ? ([Number(collar[1]), Number(collar[2])] as const) : null, number, american: /^\d{2}\s?(?:[rslt]|reg|regular|short|long|tall)$/i.test(twin) && !onLegs(category) };
  });
  const numbers = parts.flatMap((p) => (p.number === null || p.read.system ? [] : [p.number]));
  const american = parts.some((p) => p.american);
  const shared = meaningOf(category, numbers, null, american);
  const under = new Map([...new Set(parts.map((p) => p.read.system))].flatMap((s) => (s ? [[s, meaningOf(category, parts.flatMap((p) => (p.read.system === s && p.number !== null ? [p.number] : [])), s, false)] as const] : [])));
  return new Map(parts.map((p) => [p.size, one(p)] as const));

  function one({ read, number, collar, text }: (typeof parts)[number]): Label | null {
    if (NO_SIZE.test(text)) return null;
    const length = read.length === 'regular' ? null : (read.length as Label['length']);
    const secondCm = read.second ? Number(read.second) * INCH : null;
    if (collar) {
      const [a, b] = collar;
      const neck = a < 20 ? a * INCH : a;
      if (neck >= 33 && neck <= 56) return { ...plain, scale: 'neck', key: collarKey(neck), cm: chestOfNeck(neck), neckCm: neck, secondCm: b >= 30 && b <= 38 && a < 20 ? b * INCH : null, length };
    }
    if (number !== null) {
      const m = read.system ? under.get(read.system) : shared;
      if (!m) return null;
      if (m.scale === 'number') return { ...plain, scale: 'number', key: `number ${number}`, letters: [COUNTED[Math.min(number, COUNTED.length - 1)]!], unsure: m.unsure, length };
      if (m.scale === 'neck') {
        const neck = m.inches ? number * INCH : number;
        // A shirt size among collars, such as 50 beside 38, is a chest.
        return neck <= 47 ? { ...plain, scale: 'neck', key: collarKey(neck), cm: chestOfNeck(neck), neckCm: neck, secondCm, length } : { ...plain, scale: 'eu', key: `eu ${number}`, cm: number * 2, unsure: 3, length };
      }
      const cm = onLegs(category) ? (m.scale === 'us' ? number : number - (m.french ? 12 : 16)) * INCH : m.scale === 'us' ? number * INCH : number * 2;
      return { ...plain, scale: m.scale, key: `${m.french ? 'fr' : m.scale} ${number}`, cm, unsure: m.unsure, secondCm: onLegs(category) ? secondCm : null, length };
    }
    const letter = letterOf(text) ?? letterOf(read.size);
    if (letter) return { ...plain, key: letter, letters: [letter], length };
    const several = text.split(/\s*[/(,-]\s*|\s+/).map((t) => letterOf(t.replace(/\)$/, ''))).filter((l): l is string => l !== null);
    if (several.length) return { ...plain, key: [...new Set(several)].slice(0, 2).join('/'), letters: [...new Set(several)].slice(0, 2), unsure: 1.5, length };
    return null;
  }
}
