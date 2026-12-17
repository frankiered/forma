import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { StoreAdapter } from '@/retailers/contract';
import { rowsOf, tableCharts, visibleText } from '@/retailers/shared';
import { shopifyStore, type ListedProduct, type ShopifyProduct } from '@/retailers/shopify';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import { readSize } from '@/server/search/size';

const GROUPS: Record<string, CategoryId> = { 'shirt jackets': 'jacket', gilets: 'jacket', 'fleece tops': 'knitwear', 'knitted vests': 'knitwear', 'long sleeve tops': 'tshirt' };
/**
 * The shop's own group, such as "cat_low:Jumpers", says what a piece is. Titles start with the maker, and "Polo Ralph Lauren", "Nudie Jeans" and
 * "Portuguese Flannel" name a garment that the piece may not be. The group "Shirt Jackets" holds both overshirts and wax jackets.
 */
function kindOf({ title = '', vendor = '', tags }: Pick<ListedProduct, 'title' | 'vendor' | 'tags'>): CategoryId | null {
  const group = [tags ?? []].flat().find((t) => t.startsWith('cat_low:'))?.slice(8) ?? '';
  const name = title.toLowerCase().startsWith(vendor.toLowerCase()) ? title.slice(vendor.length) : title;
  const kind = GROUPS[group.toLowerCase()] ?? categoryFrom(group);
  if (kind === 'jacket') return /shirts?\b/i.test(name) && !/\b(jacket|coat)\b/i.test(name) ? 'shirt' : kind;
  if (kind === 'shirt') return /\bjacket\b/i.test(name) ? 'jacket' : kind;
  return kind === 'knitwear' && /\bpolo( sweatshirt)?$/i.test(name) ? 'polo' : kind;
}

/** Each maker writes sizes in its own way. These are the spellings seen: 'XLarge', '2 (S)', '(M-ASIA/S-US)', '30"', '32x 34' and '28 inch Waist x 32 inch Leg'. */
const WORDS: Record<string, string> = { xxxsmall: 'XXXS', xxsmall: 'XXS', xsmall: 'X-Small', xlarge: 'X-Large', xxlarge: 'XX-Large', xxxlarge: 'XXXL' };
const worded = (size: string) => WORDS[size.toLowerCase().replace(/[ -]/g, '')] ?? size;
function sizeOf(text: string): { size: string; length?: string } {
  const legs = /^(\d{2})(?:"+| inch waist)?(?:\s*x\s*(\d{2})\b.*)?$/i.exec(text);
  if (legs) return { size: legs[1]!, ...(legs[2] ? { length: legs[2] } : {}) };
  const american = /^\(\w+-ASIA\/(\w+)-US\)$/i.exec(text)?.[1];
  const named = /^\d{1,2}"?\s?\(([a-z]+)\)$/i.exec(text)?.[1] ?? /^([a-z-]+) \(\d\)$/i.exec(text)?.[1];
  return { size: american ?? worded(named ?? text.replace(/^IT ?(?=\d)/i, 'IT ')) };
}

/** Columns that only name the size in another country. "UK Chest 38" stands in END.'s own table for makers without one, the same numbers for each of them. */
const COUNTRY = /^(uk|us|eu|it|fr|de|jp|asia|mens uk)\b/i;
const CENTIMETERS = /\bcms?\b/i;
const INCHES = /"|\(in\.?\)/i;
/**
 * The size guide of a piece. END. fills one drawer with different things, so the headings and the numbers decide which it is: names of sizes in other
 * countries, the body that the maker cuts for ('Chest "' 38-40), or the garment ("Shoulder", "Chest", "Sleeve", "Back" of 23, 24, 8.5 and 26.5).
 */
function sizeGuide($: cheerio.CheerioAPI, sizes: string[], category: CategoryId | null): ChartResult[] {
  // The drawer says "S" or "XX-Small" where the buttons say "Small" or "XXS". The name on the button is the one that counts.
  const sold = new Map(sizes.map((s) => [readSize(sizeOf(s).size).size, sizeOf(s).size] as const));
  const button = (s: string | undefined) => (s ? sold.get(readSize(sizeOf(s).size).size) : undefined);
  return $('.drw-SizeGuide_Table table').toArray().slice(0, 4).flatMap((table): ChartResult[] => {
    let rows = rowsOf($, table).map((r) => r.map((c) => c.replace(/[“”″]/g, '"')));
    // A row for each size. Where the sizes stand at the top, the table is turned.
    if (rows[0]?.slice(1).some(button)) rows = rows[0].map((_, i) => rows.map((r) => r[i] ?? ''));
    const [head = [], ...lines] = rows;
    const kept = lines.filter((r) => button(r[0]));
    // The same width can stand there in inches and in centimeters. One of them is enough.
    const part = (h: string) => h.replace(CENTIMETERS, '').replace(INCHES, '').trim().toLowerCase();
    const columns = head.flatMap((h, i) => (i === 0 || COUNTRY.test(h) || (!CENTIMETERS.test(h) && head.some((o) => CENTIMETERS.test(o) && part(o) === part(h))) ? [] : [{ h, cells: kept.map((r) => r[i] ?? '') }]));
    if (!kept.length || !columns.length) return [];
    const said = [...columns.map(({ h }) => h), ...columns.flatMap(({ cells }) => cells)].join(' ');
    /** The widest number of the largest size, also when that size is not sold. */
    const widest = Math.max(0, ...columns.filter(({ h }) => /^(chest|waist)/i.test(h)).flatMap(({ h }) => lines.flatMap((r) => r[head.indexOf(h)]?.match(/\d+(\.\d+)?/g) ?? [])).map(Number));
    // MKI gives no unit. A chest of 22.5 to 27.5 is half a garment in inches, and as centimeters it would fit nobody.
    const unit = CENTIMETERS.test(said) ? 'cm' as const : INCHES.test(said) || (widest > 0 && widest < 36) ? 'in' as const : undefined;
    // The largest man is wider than 80 cm, so a table that ends below that shows half of a garment. And nobody has a rise or a hem.
    const legs = columns.some(({ h }) => /\brise\b|\bhem\b|leg opening/i.test(h));
    const flat = widest > 0 && widest * (unit === 'in' ? 2.54 : 1) < 80;
    const grid = [['', ...kept.map((r) => button(r[0])!)], ...columns.map(({ h, cells }) => [flat && /^back$/i.test(h) ? 'Back length' : h, ...cells])];
    return [parseChart(grid, { context: `${title($)} size guide`, unit, kind: flat ? 'garment_flat' : legs ? undefined : widest ? 'body' : undefined, knownSizes: grid[0]!.slice(1), category: category ?? undefined, reliability: flat || legs ? 'retailer_product' : 'retailer_generic' })];
  });
}
const title = ($: cheerio.CheerioAPI) => plain($('.drw-SizeGuide_Title').first().text(), 80).replace(/ size guide$/i, '');

/** The US storefront. Without this path the files and lists answer in pounds, even to a visitor who gets the page in dollars. */
const US = 'www.endclothing.com/en-us';

/**
 * Nothing in the files names the color but the end of the stock number: "AC91436-Small-AuroraInk". A name of more than ten letters is written without its
 * vowels and then cut, such as "VntgBlck" or "HthrGry&Bl". Of those only the words that can mean one thing are read.
 */
const SHORT: Record<string, string> = {
  blck: 'Black', wht: 'White', nvy: 'Navy', gry: 'Grey', bl: 'Blue', grn: 'Green', brwn: 'Brown', olv: 'Olive', khk: 'Khaki', rd: 'Red', pnk: 'Pink', prpl: 'Purple', yllw: 'Yellow', orng: 'Orange',
  brgndy: 'Burgundy', chrcl: 'Charcoal', crm: 'Cream', ecr: 'Ecru', bg: 'Beige', indg: 'Indigo', gld: 'Gold', slvr: 'Silver', drk: 'Dark', lght: 'Light', mdm: 'Medium', vntg: 'Vintage', wshd: 'Washed', hthr: 'Heather', mrl: 'Marl',
};
const SHADES = new Set(['Dark', 'Light', 'Medium', 'Vintage', 'Washed', 'Heather', 'Marl']);
const NAMES = new Set(Object.values(SHORT));
function colourFromStockNumber(sku: string): string {
  const code = /^[A-Z]{2}\d+-.+?-((?:Off-)?[^-]+)$/.exec(sku)?.[1] ?? '';
  const parts = code.match(/&|\d+(?:[A-Z](?!\p{Ll}))?|\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}\p{Ll}*/gu) ?? [];
  const whole = /[aeiou]/.test(code);
  // The last of ten letters may be the start of a longer word: "Bl" of "Blck", or "Fores" of "Forest".
  const last = code.length >= 10 ? parts.length - 1 : -1;
  const words = parts.flatMap((part, i) => {
    const word = part === '&' ? part : i === last && part === 'Bl' ? undefined : SHORT[part.toLowerCase()] ?? (whole && (i !== last || NAMES.has(part)) ? part : undefined);
    return word ? [word] : [];
  });
  // "Dark" counts in front of a color, and "&" between two of them.
  const said = whole ? words : words.filter((w, i) => (w === '&' ? NAMES.has(words[i - 1] ?? '') : !SHADES.has(w) || (words[i + 1] !== undefined && words[i + 1] !== '&')));
  while (said.at(-1) === '&' || (!whole && SHADES.has(said.at(-1) ?? ''))) said.pop();
  return said.filter((w, i) => w !== said[i - 1]).join(' ').replace(/^& /, '');
}
function colourOf(variants: { sku?: string | null }[] | undefined): string {
  const names = new Set((variants ?? []).map((v) => colourFromStockNumber(v.sku ?? '')));
  return names.size === 1 ? [...names][0]! : '';
}

/** END. runs on Shopify and sells other makers' goods, so the vendor on each product is the brand. */
const base = shopifyStore({
  id: 'endclothing', label: 'END. Clothing', host: 'endclothing.com',
  colourFrom: (p) => colourOf(p.variants),
  charts: ($, sizes, p) => ($('.drw-SizeGuide').length ? sizeGuide($, sizes, kindOf(p) ?? categoryFrom(p.title ?? '')) : tableCharts($, sizes, p.title ?? '')),
  lists: {
    at: US, currency: 'USD',
    collections: {
      tshirt: ['mens-t-shirts', 'mens-tops'], polo: ['mens-tops', 'mens-knitwear', 'mens-hoodies-and-sweats', 'mens-polo-ralph-lauren'], shirt: ['mens-shirts', 'mens-jackets'], knitwear: ['mens-knitwear', 'mens-hoodies-and-sweats'],
      jacket: ['mens-jackets', 'mens-coats'], trousers: ['mens-trousers'], jeans: ['mens-jeans'], shorts: ['mens-shorts'],
    },
    only: (p) => [p.tags ?? []].flat().includes('gender:Mens') && kindOf(p) !== null,
    kind: kindOf,
  },
});

const endclothing: StoreAdapter = {
  ...base,
  canonical(url) {
    const handle = /\/products\/([^/?#]+)/.exec(url.pathname)?.[1]?.replace(/\.(js|json)$/, '');
    return handle ? `https://${US}/products/${handle}` : base.canonical(url);
  },
  lists: {
    categories: base.lists!.categories,
    read: async (net, category) => (await base.lists!.read(net, category)).map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v, ...sizeOf(v.size) })) })),
  },
  parse(sources, url, fetchedAt) {
    const product = base.parse(sources, url, fetchedAt);
    const page = sources.find((s) => s.kind !== 'data')?.text ?? '';
    const text = visibleText(cheerio.load(page));
    const code = /Style Code:\s*([A-Za-z0-9][\w./-]{2,30})/.exec(text)?.[1];
    // The size table on END. pages converts size labels between countries. It holds no garment measurements.
    const converts = /EU\/FR\/IT/.test(text) && /UK\/US/.test(text);
    const notes = converts ? [...product.notes.filter((n) => !/does not say inches or centimeters/.test(n)), 'The size table converts size labels between countries. It has no garment measurements.'] : product.notes;
    let file: ShopifyProduct = {};
    try { file = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct; } catch { /* no product file */ }
    const category = kindOf(file) ?? product.category;
    const named = titleCase(plain(/data-product-labels-el="name"\s+data-default="([^"]{1,80})"/.exec(page)?.[1], 80));
    const label = (text: string) => { const s = sizeOf(text); return s.length ? `${s.size} ${s.length}` : s.size; };
    return {
      ...product, notes, ...(category ? { category } : {}),
      variants: product.variants.map((v) => ({ ...v, ...sizeOf(v.size), ...(named ? { colour: named } : {}) })),
      measurements: product.measurements.map((m) => ({ ...m, size: label(m.size) })),
      bodyRanges: product.bodyRanges.map((b) => ({ ...b, size: label(b.size) })),
      ...(code ? { styleCode: code, evidence: [...product.evidence, { field: 'styleCode', value: code, excerpt: `Style Code: ${code}`, reliability: 'retailer_product' as const }] } : {}),
    };
  },
};

export default endclothing;
