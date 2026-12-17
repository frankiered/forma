import { below } from '@/engine/judge';
import { LEARNED } from '@/sizing/model.generated';
import type { CategoryId } from './categories';

/** The body numbers that clothing labels are made of. Nothing here is a score. */
export interface LabelBody { chestCm: number | null; trouserWaistCm: number | null; neckCm: number | null }
export interface LabelAdvice {
  /** Best first. More than one where only the length differs, or where two are equally near. */
  sizes: string[];
  /** For a sentence: `33 or 34`, without the lengths. */
  spoken: string;
  sentence: string;
  /** From 0 to 1, how likely this size is the right one. Labels differ so much from brand to brand that it is never high. */
  likelihood: number;
}
export interface LabelledPiece {
  category: string;
  sizes: string[];
  bodyRanges: { size: string; measure: string; minCm: number; maxCm: number }[];
  /** What the store says: 1 to take a size larger, -1 a size smaller. */
  advice?: -1 | 0 | 1 | null;
}

/** The one size to open on. Null where a length or one of two sizes is still the person's to choose. */
export const closestIn = (advice: LabelAdvice | null | undefined): string | null => (advice?.sizes.length === 1 ? advice.sizes[0]! : null);

const LEGS: CategoryId[] = ['trousers', 'jeans', 'shorts'];
const INCH = 2.54;
/** A shirt is bought with room for a finger at the collar. */
const COLLAR_ROOM_CM = 1.27;
const either = (names: string[]) => [...new Set(names)].join(' or ');
const tidy = (n: number) => String(Math.round(n * 10) / 10);

// How one label is written ----------------------------------------------------------------
const SYSTEM = /^(US|UK|EU|IT|FR)[ -]?(?=\d)|(?<=\d)[ -]?(US|UK|EU|IT|FR)$/i;
/** `40R`, `40 Long`: only American jackets have a letter for the length behind the chest. */
const AMERICAN = /^\d{2}\s?(?:[rslt]|reg|regular|short|long|tall)$/i;
interface Label { size: string; /** As the person would say it. */ name: string; system: string | null; n: number; american: boolean }

/** `34`, `34x32`, `32/33`, `W34 L32`, `34W 32L`, `38R` and `34 Regular` all start with the number that counts. `IT 46` says whose number it is. */
function numbered(size: string): Label | null {
  const text = size.trim().replace(/ ?½| 1\/2\b/, '.5');
  const system = SYSTEM.exec(text);
  const rest = text.replace(SYSTEM, '');
  const n = /^w?\s?([1-9]\d(?:\.5)?)(?![\d.])/i.exec(rest) ?? /^(\d)$/.exec(rest);
  return n ? { size, name: String(Number(n[1])), system: (system?.[1] ?? system?.[2])?.toUpperCase() ?? null, n: Number(n[1]), american: AMERICAN.test(rest) } : null;
}
/** `Medium`, `X-Large`, `3X-Large`, `XXL`, `LT` and `M / Short` in one spelling: `M`, `XL`, `3XL`, `2XL`, `L` and `M`. */
function letterOf(size: string): string | null {
  const plain = size.toLowerCase().replace(/[\s/,(]+(?:short|regular|reg|tall|long)\)?$/, '').replace(/extra/g, 'x').replace(/[\s-]/g, '').replace('small', 's').replace('medium', 'm').replace('large', 'l').replace(/([ml])t$/, '$1');
  const m = /^(\d?)(x*)([sml])$/.exec(plain);
  if (!m || (m[1] && !m[2]) || (m[2] && m[3] === 'm')) return null;
  const many = m[1] ? Number(m[1]) : m[2]!.length;
  return `${many > 1 ? many : ''}${many ? 'X' : ''}${m[3]!.toUpperCase()}`;
}

// What the labels of one piece mean -------------------------------------------------------
/**
 * The body that 0, 1, 2 are cut for at brands that count their sizes, in cm: the middle of the charts of Moncler, Thom Browne and Homme Plissé Issey Miyake (`src/sizing/charts`, read 2026-12-17).
 * They are up to 8 cm apart, so this is a guess and says so.
 */
const COUNTED = { chest: [89, 91.5, 95.5, 99.5, 104, 111], waist: [73.5, 76.5, 80.5, 84.5, 89, 95.5] };
/** How a label is read: `at` is the number this body would have on it, `near` how far off a label may be, and `sd` how far brands are apart. All in the unit of the label. */
interface Scale { from: number; to: number; at: number; near: number; sd: number; text: string }
/** Two people with the same body do not take the same size. Assumed to be as much as one number on a label. */
const TASTE = 1;

/** Beside 38, a collar has 39 and a chest has 40. */
const inTwos = (numbers: number[]): boolean => new Set(numbers).size >= 3 && numbers.every((n) => n % 2 === 0);

/**
 * The errors are how far the brands of `src/sizing/charts` lie apart (read 2026-12-17): a waist in inches 1.9 over seven brands, an Italian one 1.6 over nine, a chest in inches 0.7 over seven, a European one 1.2 over thirteen.
 * French numbers are on the charts of only three (AMIRI, Moncler, Versace). There a French top is four less than an Italian one, and French trousers are the waist in inches and twelve.
 */
function scaleFor(category: string, labels: Label[], body: LabelBody): Scale | null {
  const numbers = labels.map((l) => l.n);
  const [lowest, highest] = [Math.min(...numbers), Math.max(...numbers)];
  const system = labels.every((l) => l.system === labels[0]!.system) ? labels[0]!.system : null;
  const american = system === 'US' || system === 'UK' || labels.some((l) => l.american);
  const { chestCm: chest, trouserWaistCm: waist, neckCm: neck } = body;
  if (LEGS.includes(category as CategoryId)) {
    if (waist === null) return null;
    const inches = waist / INCH;
    // Sandro sells shorts from 36 or 40 to 46. An American run that ends there has smaller sizes in it, or gaps.
    const looksFrench = !system && lowest >= 36 && lowest < 42 && highest >= 44 && highest <= 48 && inTwos(numbers);
    if (system === 'FR' || looksFrench) {
      const doubt = looksFrench ? ' It could also be a waist in inches, so check before you order.' : ' Brands differ, so check before you order.';
      return { from: 34, to: 60, at: inches + 12, near: 1.1, sd: looksFrench ? 4 : 2.4, text: `Your trouser waist is ${tidy(waist)} cm, which is about ${tidy(inches + 12)} on a French label.${doubt}` };
    }
    return american || (!system && lowest < 42 && highest < 58)
      ? { from: 24, to: 60, at: inches, near: 1.1, sd: 1.9, text: `Your trouser waist is ${tidy(inches)} in, and the label is a waist in inches. Many brands cut larger than they say, so check before you order.` }
      : { from: 38, to: 66, at: inches + 16, near: 1.1, sd: 1.6, text: `Your trouser waist is ${tidy(waist)} cm, which is about ${tidy(inches + 16)} on a European label. Brands differ, so check before you order.` };
  }
  if (category === 'shirt' && !american && lowest < 44 && !inTwos(numbers) && system !== 'FR' && (!system || highest < 46 || numbers.some((n) => n % 2))) {
    if (neck === null) return null;
    const collar = neck + COLLAR_ROOM_CM;
    // Brands hardly differ in a collar, but the rest of the shirt stays unknown. The error is assumed and stands for both.
    return lowest < 20
      ? { from: 13, to: 20, at: collar / INCH, near: 0.45, sd: 0.4, text: `Your neck is ${tidy(neck / INCH)} in, and the label is the collar in inches with room for a finger. It says nothing about the body.` }
      : { from: 35, to: 48, at: collar, near: 0.8, sd: 0.8, text: `Your neck is ${tidy(neck)} cm, and the label is the collar in centimeters with room for a finger. It says nothing about the body.` };
  }
  // 44, 46 and 48 alone could be large American sizes or small European ones.
  if (chest === null || lowest < 30 || (lowest >= 44 && highest <= 48 && !american && !system)) return null;
  if (american || (!system && lowest < 44)) return { from: 30, to: 60, at: chest / INCH, near: 1.1, sd: 0.7, text: `Your chest is ${tidy(chest / INCH)} in, and the label is a chest in inches. It says nothing about the waist or the length.` };
  return system === 'FR'
    ? { from: 36, to: 62, at: chest / 2 - 4, near: 1.1, sd: 1.2, text: `Your chest is ${tidy(chest)} cm, which is about ${tidy(chest / 2 - 4)} on a French label. Some French brands use the Italian number, so check before you order.` }
    : { from: 40, to: 66, at: chest / 2, near: 1.1, sd: 1.2, text: `Your chest is ${tidy(chest)} cm, and a European label is half of that. It says nothing about the waist or the length.` };
}

/** The gap between two neighboring sizes of a list. */
const stepOf = (numbers: number[]): number => {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  return sorted.length < 2 ? 0 : (sorted.at(-1)! - sorted[0]!) / (sorted.length - 1);
};
/** The chance that a label which is `off` from the person is still the right one. */
const chance = (off: number, near: number, sd: number): number => Math.round((below((near - off) / sd) - below((-near - off) / sd)) * 100) / 100;
/** Where nothing but a habit or the store's own chart speaks. Assumed. */
const BY_HABIT = 0.5;
const BY_CHART = 0.6;
const SAID = { [-1]: ' The store says to take a size down.', 0: '', 1: ' The store says to take a size up.' } as const;

/**
 * The size to start with where nothing better is known than the label: by the store's own chart, else by what the label means, else the size you usually take.
 * Null where that would be a guess out of nothing.
 */
export function labelSize({ category, sizes, bodyRanges, advice }: LabelledPiece, body: LabelBody, usual: string): LabelAdvice | null {
  if (category === 'tshirt') return null;
  const legs = LEGS.includes(category as CategoryId);
  const [measure, mine, part] = legs ? (['waist', body.trouserWaistCm, 'waist'] as const) : (['chest', body.chestCm, 'chest'] as const);
  if (mine !== null) {
    const fits = bodyRanges.filter((r) => r.measure === measure && r.minCm <= mine && mine <= r.maxCm).map((r) => r.size);
    const sold = sizes.filter((s) => fits.some((f) => s === f || s.startsWith(`${f} `)));
    if (sold.length) return { sizes: sold, spoken: either(fits), sentence: `The store’s chart gives ${either(fits)} for your ${part}. It says who the brand cuts for, not how this piece fits.`, likelihood: BY_CHART };
  }

  const where = legs ? 'trouser waist' : part;
  const said = advice ?? 0;
  /** The labels nearest to this body, two where they are as good as equal. */
  const nearest = (labels: Label[], { from, to, at, near, sd }: Omit<Scale, 'text'>, text: (spoken: string) => string): LabelAdvice | null => {
    const wanted = at + said * stepOf(labels.map((l) => l.n));
    const off = (l: Label) => Math.abs(l.n - wanted);
    const close = labels.filter((l) => l.n >= from && l.n <= to && off(l) <= near);
    if (!close.length) return null;
    const least = Math.min(...close.map(off));
    const best = close.filter((l) => off(l) <= least + 0.15).sort((a, b) => off(a) - off(b));
    const spoken = either([...best].sort((a, b) => a.n - b.n).map((l) => l.name));
    return { sizes: best.map((l) => l.size), spoken, sentence: `${text(spoken)}${SAID[said]}`, likelihood: chance(least, near, sd) };
  };

  const numbers = sizes.flatMap((size) => numbered(size) ?? []);
  if (numbers.length) {
    if (numbers.every((l) => l.n < 10)) {
      const bodies = COUNTED[measure];
      const counted = numbers.flatMap((l) => (bodies[l.n] === undefined ? [] : [{ ...l, n: bodies[l.n]! }]));
      return mine === null ? null : nearest(counted, { from: 0, to: 200, at: mine, near: 3, sd: 5 }, (it) => `Your ${where} is ${tidy(mine)} cm, so ${it} is a guess. Sizes that are only counted mean something else at every brand.`);
    }
    const scale = scaleFor(category, numbers, body);
    return scale && nearest(numbers, { ...scale, sd: Math.hypot(scale.sd, scale.near > 1 ? TASTE : 0) }, () => scale.text);
  }

  const letters = LEARNED.letters[measure];
  const lettered = sizes.flatMap((size): Label[] => {
    const name = letterOf(size);
    return name && letters[name] ? [{ size, name, system: null, n: letters[name][0], american: false }] : [];
  });
  const own = legs || !usual.trim() ? undefined : (sizes.find((s) => s.toLowerCase() === usual.trim().toLowerCase()) ?? lettered.find((l) => l.name === letterOf(usual))?.size);
  if (own && !said) return { sizes: [own], spoken: letterOf(own) ?? own, sentence: `You usually take ${letterOf(own) ?? own}. Nothing here says how this one is cut.`, likelihood: BY_HABIT };
  const habit = own && lettered.find((l) => l.size === own);
  if (habit) return nearest(lettered, { from: 0, to: 200, at: habit.n, near: 3.5, sd: 5 }, () => `You usually take ${habit.name}.`);
  // Their size is not sold, so the next one would be the wrong one.
  if (!legs && letterOf(usual)) return null;
  return mine === null ? null : nearest(lettered, { from: 0, to: 200, at: mine, near: 3.5, sd: 4 }, (it) => `Your ${where} is ${tidy(mine)} cm, and most size charts give ${it} for that. Letters differ from brand to brand, so check before you order.`);
}
