import { LIKELY, MAYBE, sizeName } from '@/engine/say';
import type { Basis, FabricGroup, HemType, Landmark, Level, Method, Region, Reliability, Stretch, Unit, Verdict } from '@/engine/types';
import { formatNumber } from '@/engine/units';

export const VERDICT: Record<Verdict, string> = { strong: 'Strong match', try_first: 'Try it first', skip: 'Skip', insufficient: 'Not enough data' };
/** What an answer rests on. Nobody should take an estimate for a measurement. */
export const BASIS: Record<Basis, string> = { measured: 'Measured on this piece', partly_measured: 'Partly measured, the rest estimated', size_chart: 'Estimated from a size chart', label: 'Estimated from the label alone' };
/** The answer in two words. It stays in words, because a percentage would promise more than an estimate knows. */
export const answer = (verdict: Verdict, likelihood: number | null): string =>
  verdict !== 'try_first' || likelihood === null ? VERDICT[verdict] : likelihood >= LIKELY ? 'Likely fits' : likelihood >= MAYBE ? 'May fit' : 'Long shot';

const SIZES: Record<string, string> = { XXS: 'Extra extra small', XS: 'Extra small', S: 'Small', M: 'Medium', L: 'Large', XL: 'Extra large', XXL: 'Extra extra large' };
/** `M Short` is "Medium short", `M or L` is "Medium or large", and a number stays "Size 34". */
export function sizeWord(size: string): string {
  const several = size.trim().split(/ or /i).map(sizeName);
  if (several.length > 1) {
    const words = several.map((s) => SIZES[s.toUpperCase()]);
    return words.every((w) => w) ? words.map((w, i) => (i ? w!.toLowerCase() : w!)).join(' or ') : `Size ${several.join(' or ')}`;
  }
  const [letters = '', ...cut] = several[0]!.split(/\s+/);
  const word = SIZES[letters.toUpperCase()];
  return word ? [word, ...cut.map((c) => c.toLowerCase())].join(' ') : `Size ${several[0]}`;
}
/** The same inside a sentence. Letters that are not words stay as the shop writes them. */
export const inSentence = (size: string): string => `${sizeWord(size)[0]!.toLowerCase()}${sizeWord(size).slice(1)}`;
/** The whole answer for a piece in a list: `Medium likely fits.` */
export function fitLine(verdict: Verdict, likelihood: number, size: string, soldOut: boolean): string {
  const but = soldOut ? ', but is sold out' : '';
  if (verdict === 'skip') return 'Unlikely to fit.';
  if (verdict === 'strong') return `Strong match in ${inSentence(size)}${but}.`;
  return `${sizeWord(size)} ${likelihood >= LIKELY ? 'likely fits' : likelihood >= MAYBE ? 'may fit' : 'is a long shot'}${but}.`;
}
export const TONE: Record<Verdict, string> = { strong: 'good', try_first: 'warn', skip: 'bad', insufficient: 'quiet' };
export const STOCK = { in_stock: 'In stock', out_of_stock: 'Sold out', unknown: 'Not confirmed' } as const;
export const DECISION = { ordered: 'Ordered', kept: 'Kept', returned: 'Returned', tried_in_store: 'Tried in store' } as const;
export const STRETCH: Record<Stretch, string> = { unknown: 'Not confirmed', none: 'No stretch', low: 'Barely stretches', medium: 'Stretches moderately', high: 'Very stretchy' };
export const FABRIC: Record<FabricGroup, string> = { low: 'Barely stretches', medium: 'Stretches moderately' };
export const HEM: Record<HemType, string> = { unknown: 'Not stated', straight: 'Straight', curved: 'Curved', split: 'Split' };
export const LEVEL: Record<Level, string> = { high: 'High', medium: 'Medium', low: 'Low' };
export const METHOD: Record<Method, string> = { flat_rested: 'Flat, rested', flat_retailer: 'Flat, by the shop', circumference_halved: 'Circumference, halved', unstated: 'Method not stated', stretched: 'Stretched' };
export const LANDMARK: Record<Landmark, string> = { same: 'Same points as yours', similar: 'Similar points', unknown: 'Points not confirmed', different: 'Different points' };
export const RELIABILITY: Record<Reliability, string> = { owner_measured: 'Your tape', manual: 'Typed in', retailer_product: 'Product page', retailer_generic: 'Brand-wide chart' };
/** A risk in two or three words, for tables. The full sentence is shown with the size. */
export const RISK: Record<string, string> = {
  chest_tight: 'Chest tight', shoulder_narrow: 'Shoulder narrow', waist_untested: 'Midsection narrower than tested', ride_up: 'May ride up', opening_untested: 'Sleeve opening narrow',
  waistband_tight: 'Waistband tight', hip_tight: 'Hip tight', thigh_tight: 'Thigh tight', neck_tight: 'Collar tight',
};
export const FILTER: Record<string, string> = { brand: 'brand', fabric: 'fabric', hem: 'hem', colour: 'color', size: 'size', price: 'price', stock: 'stock', condition: 'new or used', store: 'store', garment: 'type of garment' };

/** "A", "A and B", "A, B and C". */
export const list = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

const LONG: Region[] = ['sleeveLength', 'bodyLength'];
const DEGREE = ['', 'slightly', 'clearly', 'far too'];
/** "Slightly loose", "Clearly short", "Just right". */
export function feel(region: Region, rating: number): string {
  if (!rating) return 'Just right';
  const word = LONG.includes(region) ? (rating > 0 ? 'long' : 'short') : rating > 0 ? 'loose' : 'tight';
  const text = `${DEGREE[Math.min(3, Math.abs(rating))]} ${word}`;
  return text[0]!.toUpperCase() + text.slice(1);
}
export const RIDE_UP = ['Stayed put', 'Rode up a little', 'Rode up often', 'Would not stay down'];

const FORMAT = { day: 'numeric', month: 'short', year: 'numeric' } as const;
/** A plain date is shown as written. A moment is shown as the day it was here. */
const PLAIN_DAY = new Intl.DateTimeFormat('en-US', { ...FORMAT, timeZone: 'UTC' });
const MOMENT = new Intl.DateTimeFormat('en-US', FORMAT);
export const day = (iso: string | null | undefined): string => (!iso ? 'Undated' : iso.length === 10 ? PLAIN_DAY.format(new Date(`${iso}T00:00:00Z`)) : MOMENT.format(new Date(iso)));
/** Today as yyyy-mm-dd on the local calendar, not in UTC. */
export const localDay = (at = new Date(), timeZone?: string): string => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(at);
/** Who made it and who sells it. A shop that sells its own clothes is named once. */
export function brandAt(brand: string, store: string | null): string {
  if (!brand || !store) return brand || (store ? `At ${store}` : '');
  const [b, s] = [brand.toLowerCase(), store.toLowerCase()];
  return b === s ? store : b.startsWith(`${s} `) ? brand : `${brand} at ${store}`;
}
export function money(amount: number | null, currency: string): string {
  if (amount === null) return 'Price not confirmed';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}
export const range = (b: { min: number; max: number }, unit: Unit): string => `${formatNumber(b.min, unit)}–${formatNumber(b.max, unit)} ${unit}`;
export const spoken = (key: string): string => {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words[0]!.toUpperCase() + words.slice(1);
};
export const host = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
