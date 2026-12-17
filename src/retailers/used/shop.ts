import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter, StoreLists } from '@/retailers/contract';
import { tapeMeasurements } from '@/retailers/resale';
import { shopifyStore, type ListedProduct, type ShopifyProduct } from '@/retailers/shopify';
import { compositionFrom, plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem, type Net } from '@/server/net/problem';
import { isLegs, linesOf, readTape, sizeRemarks, styleInseam, tapeChart, type Taped } from './tape';

export { isLegs };

/** What a shop's own fields say about one piece. */
export interface UsedFacts {
  category: CategoryId; brand: string;
  /** Where the shop keeps the color outside the options. */
  colour?: string;
  /** Left out when the listing does not say. */
  condition?: 'new' | 'used';
  /** The shop's own word for the state, such as "Very good", so that it can be searched. */
  state?: string;
  /** Where the words of the listing say more than the size option, such as "(32W X 30L)". */
  size?: UsedSize;
  /** More of the shop's own words to search by. */
  words?: string;
  /** What is said about this piece alone, where the shop wraps it in words that stand on every page. */
  description?: string;
}
export interface UsedSize { size: string; length?: string }
export interface UsedShop {
  id: string; label: string;
  /** Host that answers with the lists, and the one that product addresses start with. */
  at: string; host: string;
  /** A shop that shows each visitor their own money has to say which one, because its lists do not. */
  currency: string | ((net: Net) => Promise<string>);
  /** Collections for each garment. A number behind the handle is the page of a long one. */
  collections: Partial<Record<CategoryId, (string | [handle: string, page: number])[]>>;
  /** Null for a piece that does not belong here: for women, or a pair of shoes. */
  about(product: ListedProduct): UsedFacts | null;
  /** The seller's words about one item may hold its measurements. Off where one product stands for many items. */
  oneOff: boolean;
  /** For a shop that lays every piece down and measures it: how it does that. */
  flat?: string;
  /** Numbers of one piece that stand in its name and not in its words, with what the shop says about them. */
  named?: { about: string; from(product: ListedProduct, category: CategoryId, size: string): Taped[] };
  /** Numbers of one piece that only its own page has. */
  table?(html: string, category: CategoryId, size: string): Taped[];
  /** Pieces asked for at once, 150 unless women's clothes fill half of each collection. */
  limit?: number;
}

/** Things that shops file under trousers and that nobody means by the word. A "waist overall" is an old name for a pair of pants. */
export const NOT_LEGS = /\b(bibs?|coveralls?|(?<!waist )overalls?|leggings?|tights|jumpsuits?)\b/i;
const MEASURES = /\bmeasurements?\b|\b(arm)?pit[- ]to[- ]|\bptp\b|\b(chest|waist|inseam|sleeves?|shoulders?|length|hem)\b\W{0,3}\d/i;
export const saysNumbers = (line: string): boolean => MEASURES.test(line);
/** What stands before the seller's own numbers. Those go into the chart, with their unit, and never into the words. */
export const beforeMeasures = (text: string): string => text.split(MEASURES, 1)[0]!.trim();

/** Says who a piece is for. Only plural "boys" and "girls", because "Cowboy" and "Matty Boy" are names of designs. */
export const NOT_FOR_MEN = /\b(wom[ae]n(['’]?s)?|ladies|girls['’]?|boys['’]?|youth|kids['’]?|toddlers?|infants?)\b/i;

const LENGTHS: Record<string, string> = { r: 'Regular', reg: 'Regular', regular: 'Regular', s: 'Short', sht: 'Short', short: 'Short', l: 'Long', long: 'Long', t: 'Tall', tll: 'Tall', tall: 'Tall' };
const NAMES: Record<string, string> = { SML: 'S', SMALL: 'S', MED: 'M', MEDIUM: 'M', LRG: 'L', LARGE: 'L', XLG: 'XL', XLARGE: 'XL', 'X-LARGE': 'XL', 'XX-LARGE': 'XXL', '2X-LARGE': '2XL', '3X-LARGE': '3XL', '4X-LARGE': '4XL' };
/** One size in two languages, or the same one twice: "L/G", "XLARGE/X-GRANDE", "M/M", "48/48". "M/L" is neither. */
const TWICE = /^(.+?)\s?\/\s?(?:\1|P|G|X{1,2}G|(?:X-?)?(?:PETIT|MOYEN|GRANDE?))$/i;
const named = (size: string): string => NAMES[size.toUpperCase()] ?? (/^(x{0,4}[sl]|m|[2-6]xl)$/i.test(size) ? size.toUpperCase() : size.replace(/^W?(\d{2})W?$/i, '$1').replace(/^([2-5])x$/i, '$1XL').slice(0, 20));
/** Second-hand shops write sizes as the label did: "W36-L34", "31  30", "REG L", "34-R", `32" x 30"`, "Estimated M". */
export function usedSize(label: string): UsedSize {
  const s = plain(label, 40).replace(/["”″]/g, '').replace(/^estimated (size )?/i, '').replace(/^(\d{2})\.0$/, '$1').replace(TWICE, '$1').replace(/^X([2-5])L$/i, '$1XL').trim();
  if (!s || /^(default title|see |n\/?a$|nst$)|\bfit$/i.test(s)) return { size: '' };
  const legs = /^W?(2\d|[3-5]\d)W?(?:\s*[x×]\s*|\s+|[-/](?=L))L?([2-4]\d)L?$/i.exec(s);
  // Shorts have a short inseam: "29  9" is a 29 inch waist.
  const pair = legs ?? /^W?([2-5]\d)\s+(\d|1[0-3])$/i.exec(s);
  if (pair) return { size: pair[1]!, length: pair[2]! };
  const before = /^(reg|tall|tll|sht|short|long)\s+(\S+)$/i.exec(s);
  if (before) return { size: named(before[2]!), length: LENGTHS[before[1]!.toLowerCase()]! };
  // "MR" is a regular medium and "2XR" a regular 2XL. "XS" is a size of its own.
  const after = /^(.+?)[\s/-]+(tall|short|regular|reg|long)$/i.exec(s) ?? /^(\d{2})\s?-?([rslt])$/i.exec(s) ?? /^(x{0,3}[sl]|m)-([rslt])$/i.exec(s) ?? /^(x{0,3}[sl]|m|[2-5]xl?)([rst])$/i.exec(s);
  return after ? { size: named(after[1]!), length: LENGTHS[after[2]!.toLowerCase()]! } : { size: named(s) };
}
/** "(32W X 30L)" at the end of a name is the waist and the inseam in inches, as the shop measured them. */
export function sizeInName(title: string): UsedSize | undefined {
  const m = /\((\d{2}(?:\.5)?)\s?W(?:\s?X\s?(\d{2}(?:\.\d)?)\s?L?)?\)/i.exec(title);
  return m ? { size: m[1]!, ...(m[2] ? { length: m[2] } : {}) } : undefined;
}

type Variant = NonNullable<ListedProduct['variants']>[number];
export const optionOf = (p: ListedProduct, v: Variant, name: RegExp): string => {
  const i = (p.options ?? []).findIndex((o) => name.test(o.name ?? ''));
  return i < 0 ? '' : plain([v.option1, v.option2, v.option3][i] ?? '', 80);
};
const SIZE = /size|waist/i;
const COLOUR = /colou?r/i;
const STATE = /condition/i;
const sizeOf = (p: ListedProduct, v: Variant, facts: UsedFacts): UsedSize => facts.size ?? usedSize(optionOf(p, v, SIZE));
const unique = (words: string[]) => [...new Set(words.map((w) => w.trim()).filter(Boolean))];

/** The same size in two states is one size to whoever looks for it. The cheaper one counts, and one that is there before one that is gone. */
function merged<T extends { colour: string; size: string; length?: string; price: number | null; availability: string }>(variants: T[]): T[] {
  const kept = new Map<string, T>();
  const rank = (v: T) => (v.availability === 'in_stock' ? 0 : 1) * 1e9 + (v.price ?? 1e8);
  for (const v of variants) {
    const key = `${v.colour}|${v.size}|${v.length ?? ''}`.toLowerCase();
    const other = kept.get(key);
    if (!other || rank(v) < rank(other)) kept.set(key, v);
  }
  return [...kept.values()];
}

const MOST_LISTED = 150;
const MOST_PIECES = 300;

/** Who measures a top lays it down. A waist may be given all the way around, so nothing is said about it. */
export const sellersWords = (category: CategoryId): string => `Garment measurements in the words of the seller${isLegs(category) ? '' : ', lying flat'}.`;
const STYLE = 'Garment measurements: the inseam is the one that the style is sold by.';

/** The numbers that came with the list: of this one piece, or else the inseam of the style. */
function listedChart(o: UsedShop, p: ListedProduct, category: CategoryId, words: string, sizes: string[]): ListedPiece['chart'] {
  const style = styleInseam(plain(p.title), words, category, sizes);
  if (!o.oneOff) return tapeChart(style, STYLE, category);
  const named = o.named?.from(p, category, sizes[0] ?? '') ?? [];
  if (named.length) return tapeChart(named, o.named!.about, category);
  const { taped } = readTape(words, category, sizes);
  return taped.length ? tapeChart([...taped, ...(taped.some((t) => t.name === 'Inseam') ? [] : style)], o.flat ?? sellersWords(category), category) : tapeChart(style, STYLE, category);
}

function listsOf(o: UsedShop): StoreLists {
  function piece(p: ListedProduct, wanted: CategoryId, currency: string): ListedPiece | null {
    const title = plain(p.title);
    if (!title || !p.handle || !/^[\p{L}\d_-]+$/u.test(p.handle) || NOT_FOR_MEN.test(title)) return null;
    const facts = o.about(p);
    // Somebody else has what is gone, and there is no second one.
    const left = (p.variants ?? []).filter((v) => v.available !== false);
    if (facts?.category !== wanted || !left.length || (isLegs(wanted) && NOT_LEGS.test(title))) return null;
    const description = facts.description ?? plain(p.body_html, 4000);
    const composition = compositionFrom(description);
    const type = plain(p.product_type, 60);
    const src = p.images?.[0]?.src ?? '';
    const states = unique([facts.state ?? '', ...left.map((v) => optionOf(p, v, STATE))]);
    const variants = merged(left.map((v) => ({
      colour: facts.colour ?? titleCase(optionOf(p, v, COLOUR)), ...sizeOf(p, v, facts),
      price: Number(v.price) > 0 ? Number(v.price) : null, availability: v.available === true ? 'in_stock' as const : 'unknown' as const,
    })));
    const words = linesOf(p.body_html, 6000);
    const chart = listedChart(o, p, wanted, words, [...new Set(variants.map((v) => v.size))]);
    const before = beforeMeasures(description);
    const remarks = sizeRemarks(words);
    return {
      url: `https://${o.at}/products/${p.handle}`, title, brand: facts.brand, category: wanted, imageUrl: src.startsWith('https://') ? src : null, currency,
      ...(facts.condition ? { condition: facts.condition } : {}), ...(composition ? { composition } : {}),
      // A type with a number in it is a stock number.
      text: [states.length ? `Condition: ${states.join(', ')}` : '', facts.words ?? '', /\d{3}/.test(type) ? '' : type, remarks && before.includes(remarks) ? '' : remarks, before].filter(Boolean).join('. ').slice(0, 500),
      ...(chart ? { chart } : {}), variants,
    };
  }
  return {
    categories: Object.keys(o.collections) as CategoryId[],
    async read(net, category, missed) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      const currency = typeof o.currency === 'string' ? o.currency : await o.currency(net);
      for (const entry of o.collections[category] ?? []) {
        const [handle, page] = typeof entry === 'string' ? [entry, 1] : entry;
        let products: ListedProduct[] | undefined;
        try {
          const file = await net.get(`https://${o.at}/collections/${handle}/products.json?limit=${o.limit ?? MOST_LISTED}${page > 1 ? `&page=${page}` : ''}`, { types: /json|html/i });
          products = productsIn(file.text);
          if (!products) missed?.('A part of the list could not be understood.');
        } catch (error) {
          problem ??= error;
          // A shop that refuses is asked nothing more. A collection that was renamed does not cost the others.
          if (error instanceof FetchProblem && ['blocked', 'rate_limited', 'robots'].includes(error.code)) break;
        }
        answered ||= !!products;
        for (const p of products ?? []) {
          const x = piece(p, category, currency);
          if (x && !found.has(x.url)) found.set(x.url, x);
        }
      }
      if (!answered && o.collections[category]?.length) throw problem ?? new FetchProblem('bad_type', 'The list could not be understood.');
      return [...found.values()].slice(0, MOST_PIECES);
    },
  };
}

/** Undefined for a page in place of the file, such as a check for robots. */
function productsIn(text: string): ListedProduct[] | undefined {
  try {
    const { products } = JSON.parse(text) as { products?: ListedProduct[] };
    return Array.isArray(products) ? products : undefined;
  } catch {
    return undefined;
  }
}

/** The file of a single product in the shape that a collection has, so that both are read by the same rules. */
const asListed = (f: ShopifyProduct, url: string): ListedProduct => ({
  title: f.title, handle: new URL(url).pathname.split('/').at(-1), vendor: f.vendor, product_type: f.type, tags: f.tags, body_html: f.description,
  options: (f.options ?? []).map((x) => (typeof x === 'string' ? { name: x } : x)), variants: (f.variants ?? []).map(({ option1, option2, option3, available }) => ({ option1, option2, option3, available })),
});
export const tagsOf = (p: ListedProduct): string[] => (Array.isArray(p.tags) ? p.tags : (p.tags ?? '').split(',')).map((t) => t.trim());

/** The same numbers on the piece's own page. What the page has in a table comes first, then the words, then the name. */
function ownMeasurements(o: UsedShop, product: ListedProduct, html: string, category: CategoryId, sizes: string[]): ReturnType<typeof tapeMeasurements> | null {
  const size = sizes[0] ?? '';
  const name = plain(product.title);
  const words = linesOf(product.body_html, 6000);
  const style = styleInseam(name, words, category, sizes);
  if (!o.oneOff) return style.length ? tapeMeasurements({ taped: style, bare: [] }, { category }) : null;
  const table = o.table?.(html, category, size) ?? [];
  if (table.length) return tapeMeasurements({ taped: table, bare: [] }, { category, flat: true });
  const tape = readTape(words, category, sizes);
  if (tape.taped.length) return tapeMeasurements(tape, { category, flat: !!o.flat });
  const named = o.named?.from(product, category, size) ?? [];
  return tapeMeasurements({ taped: named.length ? named : style, bare: tape.bare }, { category });
}

/** A second-hand shop on Shopify. Its public files say what is for sale, and only what the shop itself writes about a piece is repeated. */
export function usedShop(o: UsedShop): StoreAdapter {
  const base = shopifyStore({ id: o.id, label: o.label, host: o.host, ...(o.oneOff ? { charts: () => [] } : {}) });
  return {
    ...base,
    lists: listsOf(o),
    parse(sources, url, fetchedAt) {
      const read = base.parse(sources, url, fetchedAt);
      let file: ShopifyProduct = {};
      try { file = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct; } catch { /* no product file */ }
      const product = asListed(file, url);
      const facts = o.about(product);
      if (!read.title || !facts) return read;
      const all = product.variants ?? [];
      const states = unique([facts.state ?? '', ...all.filter((v) => v.available).map((v) => optionOf(product, v, STATE))]);
      const variants: ParsedVariant[] = merged(read.variants.map((v, i) => {
        const state = all[i] ? optionOf(product, all[i], STATE) : '';
        return { ...v, colour: facts.colour ?? v.colour, ...(all[i] ? sizeOf(product, all[i], facts) : {}), ...(state ? { note: `Condition: ${state}` } : {}) };
      }));
      const sold = all.length > 0 && all.every((v) => v.available === false);
      const own = ownMeasurements(o, product, sources.find((s) => s.kind !== 'data')?.text ?? '', facts.category, [...new Set(variants.map((v) => v.size))]);
      return {
        ...read, brand: facts.brand, category: facts.category, variants, condition: facts.condition ?? 'unknown', ...(sold ? { sold: true } : {}),
        notes: [...read.notes.filter((n) => !/type of garment was not clear/.test(n)), ...(states.length ? [`The shop gives the condition as ${states.join(', ')}.`] : []), ...(o.oneOff ? [`${o.label} sells single used items. The measurements below, if any, are the shop's own words for this item.`] : []), ...(own?.notes ?? [])],
        ...(own ? { measurements: own.measurements, rejected: [...read.rejected, ...own.rejected] } : {}),
        evidence: facts.condition ? [...read.evidence, { field: 'condition', value: facts.condition, excerpt: states.join(', ') || 'The shop sells used clothes.', reliability: 'retailer_product' }] : read.evidence,
      };
    },
  };
}
