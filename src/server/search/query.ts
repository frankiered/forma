import type { CategoryId } from '@/domain/categories';
import type { HemType } from '@/engine/types';
import { categoryFrom } from '../import/facts';
import { brandName, findNames, type StoreName } from './names';
import { BODY_WORD, withoutPersonal } from './personal';
import { labelPatterns } from './labels';
import { SIZE_SYSTEM, readSize, type SizeName } from './size';

/** A shopping request. It has no place for body data, so none can be passed on by accident. */
export interface ShoppingQuery {
  url: string | null;
  brands: string[]; colours: string[]; composition: string[]; fitWords: string[]; sizes: string[];
  /** Length option that goes with the size, such as short. "M Short" and "M" are different sizes. */
  length: string | null;
  /** The inseam of 32x30, or the sleeve of 15.5/34. */
  second?: string | null;
  /** The system a size was given in, such as IT. */
  sizeSystem: string | null;
  /** Asked for "100%" of the fabric, so a blend does not count. */
  pure?: boolean;
  maxPrice: number | null; currency: string; hem: HemType | null; inStockOnly: boolean; category: CategoryId;
  condition: 'new' | 'used' | 'any';
  /** Ids of the stores that were named. Empty means any store. */
  stores: string[];
  /** Remaining plain words. Never contains a digit. */
  terms: string[];
  /** Words and numbers nobody here knows. The words are also in `terms`. */
  unclear: string[];
  /** False when nothing in the text was a garment, color, fabric, brand, store, size or price. */
  clear: boolean;
  /** Personal details that were taken out of the request. */
  removed: string[];
}

const COLOURS: [string, RegExp][] = [
  ['navy', /\bnavy\b/i], ['black', /\bblack\b/i], ['off white', /\b(off[- ]white|ecru|ivory|cream)\b/i], ['white', /(?<!off[- ])\bwhite\b/i], ['charcoal', /\bcharcoal\b/i], ['grey', /\bgr[ae]y\b/i],
  ['blue', /\bblue\b/i], ['brown', /\b(brown|chocolate)\b/i], ['olive', /\bolive\b/i], ['green', /\bgreen\b/i], ['beige', /\b(beige|stone|sand|tan)\b/i], ['burgundy', /\b(burgundy|wine)\b/i], ['red', /\bred\b/i],
  ['khaki', /\bkhaki\b/i], ['pink', /\bpink\b/i], ['purple', /\bpurple\b/i], ['yellow', /\byellow\b/i], ['orange', /\borange\b/i],
];
/** The same names for the database, which writes the edge of a word differently. */
export const patternOf = (colour: string): string => (COLOURS.find(([name]) => name === colour.toLowerCase())?.[1].source ?? colour.replace(/[^\p{L}\d]+/gu, '.')).replaceAll('\\b', '\\y');
/** Every colour a text names, in our words. */
export const coloursIn = (text: string): string[] => COLOURS.filter(([, re]) => re.test(text)).map(([name]) => name);
/** The same names applied to what a shop calls its colour. */
export const colourMatches = (wanted: string, offered: string): boolean => COLOURS.find(([name]) => name === wanted.toLowerCase())?.[1].test(offered) ?? offered.toLowerCase().includes(wanted.toLowerCase());

const FIBRES = ['pima', 'supima', 'organic cotton', 'cotton', 'elastane', 'linen', 'merino', 'wool', 'cashmere', 'modal', 'lyocell', 'tencel', 'viscose', 'hemp', 'silk', 'polyester'];
const FITS = ['fitted', 'slim', 'athletic', 'tailored', 'muscle', 'regular', 'classic', 'relaxed'];
const BRANDS = ['Buck Mason', 'Massimo Dutti', 'Zara', 'Uniqlo', 'COS', 'Reiss', 'Suitsupply', 'Everlane', 'J.Crew', 'Banana Republic', 'Theory', 'Todd Snyder', 'Sunspel', 'Asket', 'Mango', 'Arket', 'Club Monaco', 'Bonobos', 'Vince', 'James Perse', 'Velva Sheen', 'Abercrombie', 'True Classic', 'Ralph Lauren', 'Lululemon'].map(brandName);
const FILLER = /^(a|an|and|any|at|brand|by|can|condition|for|from|get|i|in|is|it|like|looking|me|men|mens|men's|my|need|new|no|of|on|one|or|other|please|preferred|shirt|shirts|shop|shops|show|size|sizes|some|stock|store|stores|t|t-shirt|t-shirts|tags|tee|tees|that|the|to|tshirt|tshirts|under|via|want|with|dark|light|hem|available|usd|eur|gbp|dollars|euros?|below|less|than|max|up|you|fit|fits|fitting|cut)$/i;
const KNOWN = /^(basic|boxy|button|chest|collar|crew|crewneck|cropped|double|embroidered|essential|everyday|garment-dyed|garment|dyed|graphic|heavy|heavyweight|henley|interlock|jacquard|jersey|knit|knitted|layering|lightweight|linen-blend|blend|logo|long|long-sleeve|mercerized|mercerised|midweight|mock|neck|no-logo|oversized|piqu[eé]|plain|pocket|premium|raglan|rib|ribbed|ringer|round|seamless|short|short-sleeve|simple|sleeve|sleeved|sleeveless|slub|smooth|soft|solid|stretch|striped|stripes?|summer|terry|textured|thick|thin|turtleneck|undershirt|unbranded|v-neck|vintage|waffle|wash|washed|weight|winter)$/i;
/** Words that say how a garment is made or worn. They put the right pieces first, and never take one away. */
const KIND_OF = /^(leather|suede|shearling|denim|selvedge|selvage|corduroy|cord|flannel|fleece|down|quilted|padded|twill|canvas|tweed|herringbone|houndstooth|nylon|ripstop|waxed|alpaca|mohair|seersucker|chambray|oxford|poplin|gabardine|ponte|velvet|moleskin|pleated|pleats|wide|wide-leg|straight-leg|straight|tapered|skinny|bootcut|baggy|loose|drawstring|elastic|cuffed|field|chore|varsity|biker|moto|harrington|safari|utility|work|hooded|zip|zipped|zip-up|button-down|button-up|double-breasted|single-breasted|unstructured|unlined|lined|dress|formal|casual|smart|travel|tech|performance|running|training|golf|swim|rain|waterproof|insulated|cable|cable-knit|fisherman|chunky|fine|check|checked|checks|plaid|gingham|camp|cuban|band|grandad|spread|western|distressed|ripped|raw|light-wash|dark-wash|mid-rise|high-rise|low-rise|cropped|ankle|lightweight|heavyweight)$/i;
/** The bare names of the garments. Anything narrower, such as "chino" or "parka", also says which ones to show first. */
const BARE = /^(t-?shirts?|tees?|shirts?|polos?|knitwear|knits?|sweaters?|jackets?|coats?|pants?|trousers?|jeans?|shorts?)$/i;
/** "Blazers" finds a "blazer", and "hoodies" a "hoodie". */
const singular = (w: string): string => (/[^s]s$/i.test(w) && w.length > 4 && !/^(slacks|khakis)$/i.test(w) ? w.slice(0, -1) : w);
const BODY = new RegExp(`^(${BODY_WORD}|size|cm|mm|lb|lbs|kg|ft|feet|foot|inch|inches|pounds?|years?|old)$`, 'i');

/** True for a word that describes many pieces without being written on them. */
export const isDescription = (w: string): boolean => KNOWN.test(w);
const understands = (w: string): boolean => KNOWN.test(w) || KIND_OF.test(w) || !!categoryFrom(w);

const USED = /\b(?:pre[- ]?(?:owned|loved|worn)|second[- ]?hand|used|thrift(?:ed)?|resale|vintage(?![- ](?:wash|washed|fit|style|inspired|look|feel)))\b/i;
const ANY_CONDITION = /\b(?:new (?:or|and) (?:used|pre[- ]?owned|second[- ]?hand|vintage)|used or new|(?:in )?any condition)\b/i;
const LENGTH = String.raw`(?:[\s-]+(?:short|tall|long|regular)\b(?![\s-]*sleeve))`;
const LETTER = String.raw`x{0,4}[sl]|m|[2-5]xl|x-?small|small|medium|x-?large|large`;
const SIZES = [
  new RegExp(String.raw`\bsizes?\s+((?:(?:${SIZE_SYSTEM})\s?)?(?:\d{2}|${LETTER})\b${LENGTH}?)`, 'i'),
  new RegExp(String.raw`\b((?:${SIZE_SYSTEM})\s?\d{2}\b)`),
  new RegExp(String.raw`(?<![\w'’-])((?:${LETTER})${LENGTH})`, 'i'),
  /\bin\s+(x-?small|small|medium|x-?large|large)\b/i,
  /(?<![\w'’&.-])(x{1,4}[sl]|[2-5]xl)(?![\w'’&.-])/i,
  /(?<=\s)([SML])(?=\s|$)/,
  /(?<=\S\s+)(x{0,2}-?small|medium|x{0,2}-?large)\s*$/i,
  /^\s*(x{0,2}-?small|medium|x{0,2}-?large)(?=\s+(?!logo|print|check|plaid|pocket|graphic|strip|collar|wash|weight|heather|blue|gr[ae]y|brown|indigo|green|red|pink)\S)/i,
];
const ONLY_LENGTH = /\b(short|tall|long)[\s-](?:lengths?|sizes?|inseam)\b|\b(tall)(?=\s+(?:t-?shirts?|tees?|polos?|shirts?|sweaters?|knits?|trousers|pants|jeans|chinos)\b)/i;

/** Reads a request, or a bare address. Store names are only known when they are passed in; `readEntry` does that. */
export function parseRequest(input: string, names: StoreName[] = []): ShoppingQuery {
  const query: ShoppingQuery = {
    url: null, brands: [], colours: [], composition: [], fitWords: [], sizes: [], length: null, sizeSystem: null, maxPrice: null, currency: 'USD', hem: null, inStockOnly: false, category: 'tshirt', condition: 'new', stores: [],
    terms: [], unclear: [], clear: true, removed: [],
  };
  const whole = input.trim().slice(0, 2000);
  if (/^(https?:\/\/|www\.)\S+$/i.test(whole) || /^[\w-]+(\.[\w-]+)+\/\S+$/.test(whole)) return { ...query, url: /^https?:/i.test(whole) ? whole : `https://${whole}` };
  let text = whole.slice(0, 400).replace(/\bt shirt/gi, 't-shirt');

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

  const known = [...names, ...BRANDS.filter((b) => !names.some((n) => n.brand === b.brand))];
  const sized = ({ system, size, length }: SizeName) => {
    if (!query.sizes.includes(size)) query.sizes.push(size);
    query.sizeSystem ??= system;
    query.length ??= length;
  };
  for (const pattern of labelPatterns(categoryFrom(findNames(text, known).text))) {
    for (let m = take(pattern); m && query.sizes.length < 6; m = take(pattern)) {
      const { size, length, second, inseam } = m.groups!;
      sized(readSize([size, length].filter(Boolean).join(' ')));
      query.second ??= second ?? inseam ?? null;
    }
  }

  // Measurements of a person have no place in a web search. They are taken out and reported.
  const cleaned = withoutPersonal(text);
  text = cleaned.text;
  query.removed = cleaned.removed.slice(0, 20);

  const named = findNames(text, known);
  text = named.text;
  query.brands = named.brands;
  query.stores = named.stores.map((s) => s.id!);

  const any = take(ANY_CONDITION);
  const used = !any && take(USED);
  const kinds = new Set(named.stores.map((s) => s.condition));
  query.condition = any ? 'any' : used ? 'used' : kinds.size === 1 && kinds.has('used') ? 'used' : kinds.has('mixed') || kinds.has('used') ? 'any' : 'new';

  for (const pattern of SIZES) {
    for (let m = take(pattern); m && query.sizes.length < 6; m = take(pattern)) sized(readSize(m[1]!));
  }
  const onlyLength = take(ONLY_LENGTH);
  query.length ??= (onlyLength?.[1] ?? onlyLength?.[2])?.toLowerCase() ?? null;
  query.inStockOnly = !!take(/\b(in stock|available now)\b/i);
  const hem = take(/\b(straight|flat|curved|rounded|scoop(?:ed)?|split)[ -]hem\b/i);
  if (hem) query.hem = /straight|flat/i.test(hem[1]!) ? 'straight' : /split/i.test(hem[1]!) ? 'split' : 'curved';
  const category = categoryFrom(text);
  query.category = category ?? 'tshirt';
  query.colours = COLOURS.map(([name, re]) => ({ name, at: text.search(re) })).filter((c) => c.at >= 0).sort((a, b) => a.at - b.at).map((c) => c.name);
  query.composition = FIBRES.filter((f) => new RegExp(`\\b${f}\\b`, 'i').test(text)).filter((f, _, all) => !all.some((o) => o !== f && o.includes(f)));
  query.fitWords = FITS.filter((f) => new RegExp(`\\b${f}\\b`, 'i').test(text));

  const seen = [...query.composition.flatMap((c) => c.split(' ')), ...query.fitWords];
  const left = text.split(/[^\p{L}\d'-]+/u).map((w) => w.replace(/^['-]+|['-]+$/g, '')).filter((w) => w && !FILLER.test(w) && !BODY.test(w) && !seen.includes(w.toLowerCase()) && !COLOURS.some(([, re]) => re.test(w)) && !BARE.test(w));
  query.terms = left.filter((w) => w.length > 1 && !/\d/.test(w)).map((w) => (categoryFrom(w) ? singular(w) : w)).slice(0, 10);
  query.unclear = [...new Set(left.filter((w) => /\d/.test(w) || (w.length > 1 && !understands(w))))].slice(0, 10);
  query.clear = !!(category || any || used || query.brands.length || query.stores.length || query.sizes.length || query.length || query.hem || query.maxPrice !== null || query.colours.length || query.composition.length || query.fitWords.length || query.terms.some(understands));
  return query;
}

/**
 * What a store or a search service may be given. Sizes stay here: they are only used to filter what comes back.
 * Every field is named, so nothing that was attached to a request can travel with it.
 */
export const forStores = (q: ShoppingQuery): ShoppingQuery => ({
  url: null, brands: q.brands, colours: q.colours, composition: q.composition, fitWords: q.fitWords, pure: q.pure, maxPrice: q.maxPrice, currency: q.currency, hem: q.hem, inStockOnly: q.inStockOnly, category: q.category, condition: q.condition,
  stores: q.stores, terms: q.terms, clear: q.clear, sizes: [], length: null, sizeSystem: null, unclear: [], removed: [],
});

/** Builds the words that leave this computer. Everything in it came from the parsed shopping request. */
export function providerText(q: ShoppingQuery): string {
  const neck = q.terms.some((t) => /neck|henley|sleeveless/i.test(t));
  const kind = q.category === 'tshirt' ? (neck ? 't-shirt' : 'crew neck t-shirt') : q.category;
  return [...q.brands, "men's", q.condition === 'used' ? 'pre-owned' : '', ...q.colours, ...q.fitWords, ...q.composition, kind, q.hem && q.hem !== 'unknown' ? `${q.hem} hem` : '', ...q.terms].filter(Boolean).join(' ');
}

/** What the person should know about how the request was read. */
export function requestMessages(q: ShoppingQuery): string[] {
  const messages: string[] = [];
  if (!q.clear) messages.push('Forma could not read a garment, color, fabric, brand or store in that. Try something like “navy cotton tee under $80”.');
  if (q.removed.length) messages.push('Details about you were left out of the search.');
  const words = q.unclear.filter((w) => !/\d/.test(w));
  if (q.clear && words.length) messages.push(`Forma does not know ${words.map((w) => `“${w}”`).join(', ')}, so ${words.length === 1 ? 'it is' : 'they are'} searched as ${words.length === 1 ? 'a plain word' : 'plain words'}.`);
  if (q.clear && words.length < q.unclear.length) messages.push('A number on its own was not understood, so it was left out.');
  return messages;
}

export interface FilterInput { brand: string; colour: string; composition: string; hem: string; size: string; maxPrice: string; currency: string; inStockOnly: boolean; condition?: ShoppingQuery['condition']; stores?: string[] }
const words = (s: string): string[] => withoutPersonal(s).text.split(',').map((w) => w.replace(/[^\p{L}&.' -]/gu, '').replace(/\s+/g, ' ').trim()).filter((w) => w && !w.split(' ').some((x) => BODY.test(x))).slice(0, 5);

/**
 * A filter you filled in replaces what the sentence said, and your saved cap applies only when neither names a price.
 * Digits are dropped from names, so a measurement cannot slip through.
 */
export function withFilters(q: ShoppingQuery, f: FilterInput, saved?: { maxPrice: number | null; currency: string }): ShoppingQuery {
  const price = Number(f.maxPrice.replace(',', '.'));
  const hem = (['straight', 'curved', 'split'] as const).find((h) => h === f.hem);
  const size = readSize(f.size);
  const sized = /^(?:M|X?[SL]|[2-5]X[SL]|\d{2}(?:\.5)?)$/.test(size.size);
  const [brands, colours, composition] = [words(f.brand), words(f.colour), words(f.composition)];
  const capped = f.maxPrice.trim() !== '' && price > 0;
  const filled = !!(brands.length || colours.length || composition.length || hem || sized || capped || f.stores?.length);
  return {
    ...q, clear: q.clear || filled,
    brands: brands.length ? brands : q.brands, colours: colours.length ? colours.map((c) => c.toLowerCase()) : q.colours, composition: composition.length ? composition.map((c) => c.toLowerCase()) : q.composition,
    hem: hem ?? q.hem, ...(sized ? { sizes: [size.size], length: size.length, second: size.second, sizeSystem: size.system } : {}),
    ...(composition.length ? { pure: false } : {}),
    ...(capped ? { maxPrice: price, currency: /^[A-Z]{3}$/.test(f.currency) ? f.currency : q.currency } : q.maxPrice === null && saved?.maxPrice ? { maxPrice: saved.maxPrice, currency: saved.currency } : {}),
    inStockOnly: f.inStockOnly || q.inStockOnly, condition: f.condition && f.condition !== 'new' ? f.condition : q.condition, stores: f.stores?.length ? f.stores : q.stores,
  };
}
