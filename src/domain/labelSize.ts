import type { CategoryId } from './categories';

/** The body numbers that clothing labels are made of. Nothing here is a score. */
export interface LabelBody { chestCm: number | null; trouserWaistCm: number | null; neckCm: number | null }
export interface LabelAdvice { /** Best first. More than one where only the length differs, or where two are equally near. */ sizes: string[]; /** For a sentence: `33 or 34`, without the lengths. */ spoken: string; sentence: string }
export interface LabelledPiece { category: string; sizes: string[]; bodyRanges: { size: string; measure: string; minCm: number; maxCm: number }[] }

/** The one size to open on. Null where a length or one of two sizes is still the person's to choose. */
export const closestIn = (advice: LabelAdvice | null | undefined): string | null => (advice?.sizes.length === 1 ? advice.sizes[0]! : null);

const LEGS: CategoryId[] = ['trousers', 'jeans', 'shorts'];
const INCH = 2.54;
/** A shirt is bought with room for a finger at the collar. */
const COLLAR_ROOM_CM = 1.27;
const either = (names: string[]) => [...new Set(names)].join(' or ');
const tidy = (n: number) => String(Math.round(n * 10) / 10);
/** `34`, `34x32`, `W34 L32`, `34W 32L`, `38R` and `34 Regular` all start with the number that counts. */
const numberOf = (size: string): number | null => {
  const m = /^w?\s?(\d{2}(?:\.5)?)(?![\d.])/i.exec(size.trim());
  return m ? Number(m[1]) : null;
};

/** `40R`, `40 Long`: only American jackets have a letter for the length behind the chest. */
const AMERICAN = /^\d{2}\s?(?:[rslt]|reg|regular|short|long|tall)$/i;

/** How a label is read: `at` is the number this body would have on it, `near` how far off a label may be. */
interface Scale { from: number; to: number; at: number; near: number; text: string }
function scaleFor(category: string, numbers: number[], american: boolean, body: LabelBody): Scale | null {
  const [lowest, highest] = [Math.min(...numbers), Math.max(...numbers)];
  const { chestCm: chest, trouserWaistCm: waist, neckCm: neck } = body;
  if (LEGS.includes(category as CategoryId)) {
    if (waist === null) return null;
    const inches = waist / INCH;
    return lowest < 42
      ? { from: 24, to: 60, at: inches, near: 1.1, text: `Your trouser waist is ${tidy(inches)} in, and the label is a waist in inches. Many brands cut larger than they say, so check before you order.` }
      : { from: 42, to: 66, at: inches + 16, near: 1.1, text: `Your trouser waist is ${tidy(waist)} cm, which is about ${tidy(inches + 16)} on a European label. Brands differ, so check before you order.` };
  }
  if (category === 'shirt' && lowest < 44) {
    if (neck === null) return null;
    const collar = neck + COLLAR_ROOM_CM;
    return lowest < 20
      ? { from: 13, to: 20, at: collar / INCH, near: 0.45, text: `Your neck is ${tidy(neck / INCH)} in, and the label is the collar in inches with room for a finger. It says nothing about the body.` }
      : { from: 35, to: 48, at: collar, near: 0.8, text: `Your neck is ${tidy(neck)} cm, and the label is the collar in centimeters with room for a finger. It says nothing about the body.` };
  }
  // 44, 46 and 48 alone could be large American sizes or small European ones.
  if (chest === null || lowest < 30 || (lowest >= 44 && highest <= 48 && !american)) return null;
  return lowest < 44 || american
    ? { from: 30, to: 60, at: chest / INCH, near: 1.1, text: `Your chest is ${tidy(chest / INCH)} in, and the label is a chest in inches. It says nothing about the waist or the length.` }
    : { from: 44, to: 66, at: chest / 2, near: 1.1, text: `Your chest is ${tidy(chest)} cm, and a European label is half of that. It says nothing about the waist or the length.` };
}

/**
 * The size to start with for a garment that is not scored: by the store's own chart, else by what the label means, else the size you usually take.
 * Null where that would be a guess.
 */
export function labelSize({ category, sizes, bodyRanges }: LabelledPiece, body: LabelBody, usual: string): LabelAdvice | null {
  if (category === 'tshirt') return null;
  const legs = LEGS.includes(category as CategoryId);
  const [measure, mine, part] = legs ? (['waist', body.trouserWaistCm, 'waist'] as const) : (['chest', body.chestCm, 'chest'] as const);
  if (mine !== null) {
    const fits = bodyRanges.filter((r) => r.measure === measure && r.minCm <= mine && mine <= r.maxCm).map((r) => r.size);
    const sold = sizes.filter((s) => fits.some((f) => s === f || s.startsWith(`${f} `)));
    if (sold.length) return { sizes: sold, spoken: either(fits), sentence: `The store’s chart gives ${either(fits)} for your ${part}. It says who the brand cuts for, not how this piece fits.` };
  }

  const numbered = sizes.flatMap((size) => { const n = numberOf(size); return n === null ? [] : [{ size, n }]; });
  if (numbered.length) {
    const scale = scaleFor(category, numbered.map((x) => x.n), numbered.some((x) => AMERICAN.test(x.size.trim())), body);
    if (!scale) return null;
    const off = (x: { n: number }) => Math.abs(x.n - scale.at);
    const near = numbered.filter((x) => x.n >= scale.from && x.n <= scale.to && off(x) <= scale.near);
    if (!near.length) return null;
    const least = Math.min(...near.map(off));
    const best = near.filter((x) => off(x) <= least + 0.15).sort((a, b) => off(a) - off(b));
    return { sizes: best.map((x) => x.size), spoken: either(best.map((x) => String(x.n)).sort()), sentence: scale.text };
  }
  const own = legs || !usual.trim() ? undefined : sizes.find((s) => s.toLowerCase() === usual.trim().toLowerCase());
  return own ? { sizes: [own], spoken: own, sentence: `You usually take ${own}. Nothing here says how this one is cut.` } : null;
}
