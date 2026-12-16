import type { CategoryId } from '@/domain/categories';
import type { HemType } from '@/engine/types';
import { categoryFrom } from '../import/facts';

/** A shopping request. It has no place for body data, so none can be passed on by accident. */
export interface ShoppingQuery {
  url: string | null;
  brands: string[]; colours: string[]; composition: string[]; fitWords: string[]; sizes: string[];
  /** Asked for "100%" of the fabric, so a blend does not count. */
  pure?: boolean;
  maxPrice: number | null; currency: string; hem: HemType | null; inStockOnly: boolean; category: CategoryId;
  /** Remaining plain words. Never contains a digit. */
  terms: string[];
  /** Personal details that were taken out of the request. */
  removed: string[];
}

const COLOURS: [string, RegExp][] = [
  ['navy', /\bnavy\b/i], ['black', /\bblack\b/i], ['off white', /\b(off[- ]white|ecru|ivory|cream)\b/i], ['white', /(?<!off[- ])\bwhite\b/i], ['charcoal', /\bcharcoal\b/i], ['grey', /\bgr[ae]y\b/i],
  ['blue', /\bblue\b/i], ['brown', /\b(brown|chocolate)\b/i], ['olive', /\bolive\b/i], ['green', /\bgreen\b/i], ['beige', /\b(beige|stone|sand|tan)\b/i], ['burgundy', /\b(burgundy|wine)\b/i], ['red', /\bred\b/i],
];
/** The same names applied to what a shop calls its colour. */
export const colourMatches = (wanted: string, offered: string): boolean => COLOURS.find(([name]) => name === wanted.toLowerCase())?.[1].test(offered) ?? offered.toLowerCase().includes(wanted.toLowerCase());

const FIBRES = ['pima', 'supima', 'organic cotton', 'cotton', 'elastane', 'linen', 'merino', 'wool', 'modal', 'lyocell', 'tencel', 'hemp', 'silk', 'polyester'];
const FITS = ['fitted', 'slim', 'athletic', 'tailored', 'muscle', 'regular', 'classic', 'relaxed'];
const BRANDS = ['Buck Mason', 'Massimo Dutti', 'Zara', 'Uniqlo', 'COS', 'Reiss', 'Suitsupply', 'Everlane', 'J.Crew', 'Banana Republic', 'Theory', 'Todd Snyder', 'Sunspel', 'Asket', 'Mango', 'Arket', 'Club Monaco', 'Bonobos', 'Vince', 'James Perse', 'Velva Sheen', 'Abercrombie', 'True Classic', 'Ralph Lauren', 'Lululemon'];
const FILLER = /^(a|an|and|any|at|for|from|get|i|in|is|it|looking|me|men|mens|my|need|no|of|on|one|or|other|please|shirt|shirts|shop|shops|show|size|some|stock|t|tee|tees|that|the|to|tshirt|tshirts|under|want|with|dark|light|hem|available|usd|eur|gbp|dollars|below|less|than|max|up)$/i;
const BODY_WORD = 'chest|waist|hips?|seat|shoulders?|biceps?|arms?|neck|height|tall|weight|weigh|inseam|body ?fat';
const BODY = new RegExp(`^(${BODY_WORD}|size|cm|mm|lb|lbs|kg|ft|feet|foot|inch|inches|pounds?|years?|old)$`, 'i');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseRequest(input: string): ShoppingQuery {
  const query: ShoppingQuery = { url: null, brands: [], colours: [], composition: [], fitWords: [], sizes: [], maxPrice: null, currency: 'USD', hem: null, inStockOnly: false, category: 'tshirt', terms: [], removed: [] };
  let text = input.trim().slice(0, 400);
  if (/^(https?:\/\/|www\.)\S+$/i.test(text) || /^[\w-]+(\.[\w-]+)+\/\S+$/.test(text)) return { ...query, url: /^https?:/i.test(text) ? text : `https://${text}` };

  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(text);
    if (m) text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
    return m;
  };
  const price = take(/(?:under|below|less than|max(?:imum)?|up to|<)\s*([$€£])?\s*(\d+(?:\.\d{1,2})?)(?![\d.]*\d|\s*(?:cm|mm|in(?:ch(?:es)?)?\b(?!\s+(?:stock|size|navy|black|white|off|gr[ae]y|blue|brown|olive|green|beige|charcoal|burgundy|red|cotton|linen|pima)\b)|"|lb|kg))\s*(usd|eur|gbp|dollars|euros?|pounds)?/i);
  if (price) {
    query.maxPrice = Number(price[2]);
    const mark = `${price[1] ?? ''}${price[3] ?? ''}`.toLowerCase();
    query.currency = /€|eur/.test(mark) ? 'EUR' : /£|gbp|pounds/.test(mark) ? 'GBP' : 'USD';
  }
  if (take(/\b100\s?%\s*/)) query.pure = true;

  // Measurements of a person have no place in a web search. They are taken out and reported.
  const units = `(?:cm|mm|in(?:ch(?:es)?)?\\b|"|”|″|lbs?\\b|pounds?|kg|ft|feet|'|’)`;
  const personal = new RegExp(`(?:\\b(?:${BODY_WORD})\\s*(?:is|of|:)?\\s*)?\\b\\d+(?:[.,]\\d+)?\\s*${units}(?:\\s*\\d+(?:\\.\\d+)?\\s*(?:in\\b|"|”)?)?(?:\\s*(?:${BODY_WORD}))?|\\b(?:${BODY_WORD})\\s*(?:is|of|:)?\\s*\\d+(?:[.,]\\d+)?|\\b\\d{2}\\s?x\\s?\\d{2}\\b|\\b\\d{2}[RSL]\\b`, 'i');
  for (let m = take(personal); m && query.removed.length < 20; m = take(personal)) query.removed.push(m[0].trim());

  for (const b of BRANDS) if (take(new RegExp(`(?<![\\w])${escape(b)}(?![\\w])`, 'i'))) query.brands.push(b);
  for (let m = take(/\bsize\s+(x{0,3}s|m|x{0,4}l|small|medium|large)\b/i); m; m = take(/\bsize\s+(x{0,3}s|m|x{0,4}l|small|medium|large)\b/i)) query.sizes.push({ small: 'S', medium: 'M', large: 'L' }[m[1]!.toLowerCase()] ?? m[1]!.toUpperCase());
  query.inStockOnly = !!take(/\b(in stock|available now)\b/i);
  const hem = take(/\b(straight|flat|curved|rounded|scoop(?:ed)?|split)[ -]hem\b/i);
  if (hem) query.hem = /straight|flat/i.test(hem[1]!) ? 'straight' : /split/i.test(hem[1]!) ? 'split' : 'curved';
  query.category = categoryFrom(text) ?? 'tshirt';
  query.colours = COLOURS.map(([name, re]) => ({ name, at: text.search(re) })).filter((c) => c.at >= 0).sort((a, b) => a.at - b.at).map((c) => c.name);
  query.composition = FIBRES.filter((f) => new RegExp(`\\b${f}\\b`, 'i').test(text)).filter((f, _, all) => !all.some((o) => o !== f && o.includes(f)));
  query.fitWords = FITS.filter((f) => new RegExp(`\\b${f}\\b`, 'i').test(text));

  const used = [...query.composition.flatMap((c) => c.split(' ')), ...query.fitWords];
  query.terms = text.split(/[^\p{L}\d'-]+/u).map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter((w) => w.length > 1 && !/\d/.test(w) && !FILLER.test(w) && !BODY.test(w) && !used.includes(w.toLowerCase()) && !COLOURS.some(([, re]) => re.test(w))).slice(0, 10);
  return query;
}

/** Builds the words that leave this computer. Everything in it came from the parsed shopping request. */
export function providerText(q: ShoppingQuery): string {
  const kind = q.category === 'tshirt' ? 'crew neck t-shirt' : q.category;
  return [...q.brands, "men's", ...q.colours, ...q.fitWords, ...q.composition, kind, q.hem && q.hem !== 'unknown' ? `${q.hem} hem` : '', ...q.terms].filter(Boolean).join(' ');
}

export interface FilterInput { brand: string; colour: string; composition: string; hem: string; size: string; maxPrice: string; currency: string; inStockOnly: boolean }
const words = (s: string): string[] => s.split(',').map((w) => w.replace(/[^\p{L}&.' -]/gu, '').replace(/\s+/g, ' ').trim()).filter((w) => w && !w.split(' ').some((x) => BODY.test(x))).slice(0, 5);

/**
 * A filter you filled in replaces what the sentence said, and your saved cap applies only when neither names a price.
 * Digits are dropped, so a measurement cannot slip through.
 */
export function withFilters(q: ShoppingQuery, f: FilterInput, saved?: { maxPrice: number | null; currency: string }): ShoppingQuery {
  const price = Number(f.maxPrice.replace(',', '.'));
  const hem = (['straight', 'curved', 'split'] as const).find((h) => h === f.hem);
  const size = f.size.trim().toUpperCase();
  const [brands, colours, composition] = [words(f.brand), words(f.colour), words(f.composition)];
  const capped = f.maxPrice.trim() !== '' && price > 0;
  return {
    ...q,
    brands: brands.length ? brands : q.brands, colours: colours.length ? colours.map((c) => c.toLowerCase()) : q.colours, composition: composition.length ? composition.map((c) => c.toLowerCase()) : q.composition,
    hem: hem ?? q.hem, sizes: /^(X{0,4}[SL]|M|[2-5]X[SL])$/.test(size) ? [size] : q.sizes,
    ...(composition.length ? { pure: false } : {}),
    ...(capped ? { maxPrice: price, currency: /^[A-Z]{3}$/.test(f.currency) ? f.currency : q.currency } : q.maxPrice === null && saved?.maxPrice ? { maxPrice: saved.maxPrice, currency: saved.currency } : {}),
    inStockOnly: f.inStockOnly || q.inStockOnly,
  };
}
