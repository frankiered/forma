import type { CheerioAPI } from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import type { StoreAdapter } from '@/retailers/contract';
import { sleevesFromShoulder } from '@/retailers/sleeves';
import { parseChart } from '@/server/import/chart';
import { categoryFrom } from '@/server/import/facts';

/** A pair of trousers can have one table for all its fits, side by side: `SLIM FIT | Waist | ... | // | STRAIGHT FIT | Waist | ...`. Each part begins with its own sizes. */
function partOf(rows: string[][], title: string): string[][] {
  const head = rows[0]!;
  const starts = head.flatMap((h, i) => (/^[a-z]+ fit$/i.test(h) ? [i] : []));
  if (starts.length < 2) return [['Size', ...head.slice(1)], ...rows.slice(1)];
  const start = starts.find((i) => new RegExp(`\\b${head[i]!.split(' ')[0]!}\\b`, 'i').test(title));
  if (start === undefined) return [];
  const gap = head.indexOf('//', start);
  const part = rows.map((r) => r.slice(start, gap < 0 ? undefined : gap));
  // Several inseams stand side by side there, one for each leg length. Which one it is depends on the length that is bought.
  const keep = part[0]!.map((h) => !/inseam \S/i.test(h));
  return part.map((r, y) => r.filter((_, i) => keep[i]).map((c, i) => (i > 0 ? c : y === 0 ? 'Size' : c.replace(/\W+$/, ''))));
}
/** The size guide holds a body table and a garment table, each with an inches and a centimeters block. Only inches are read. */
function guideCharts($: CheerioAPI, sizes: string[], title: string, category: CategoryId | undefined) {
  const read = (kind: 'size-guide' | 'garment') => {
    const table = $(`table[data-table="${kind}"]`).first();
    const head = table.find('thead tr').first().find('th').toArray().map((c) => $(c).text().replace(/\s+/g, ' ').trim());
    const body = table.find('tbody[data-measurements="inches"] tr').toArray().map((tr) => $(tr).find('td').toArray().map((c) => $(c).text().replace(/\s+/g, ' ').trim()));
    if (!head.length || !body.length) return [];
    if (kind === 'size-guide') return [parseChart([head, ...body], { context: 'Body measurements, in inches', knownSizes: sizes, reliability: 'retailer_product' })];
    // `Bottom Opening` is the hem, and on a long shirt sleeve `Sleeve Opening` is the cuff.
    const own = (h: string) => h.replace(/^garment: /i, '').replace(/^bottom opening/i, 'Hem').replace(/^sleeve opening/i, category === 'shirt' && !/short[- ]sleeve/i.test(title) ? 'Cuff' : 'Sleeve opening');
    const rows = sleevesFromShoulder(partOf([head, ...body], title), 'in');
    return rows.length ? [parseChart([rows[0]!.map(own), ...rows.slice(1)], { category, context: 'Garment measurements, in inches', knownSizes: sizes, reliability: 'retailer_product' })] : [];
  };
  return [...read('size-guide'), ...read('garment')];
}

/** Titles read "The Performance Chino | Uniform | Deep Navy | Slim": the name, then the color among a line, a fit or a leg length. */
const NOT_A_COLOUR = /^(uniform|slim|athletic|standard|straight|relaxed|regular|skinny|tall|short|long|\d{2}\s*("|”|l|in)?)$/i;
const partsOf = (title = ''): string[] => title.split('|').map((part) => part.trim());
const colourOf = (title?: string): string => partsOf(title).slice(1).filter((part) => part && !NOT_A_COLOUR.test(part)).at(-1) ?? '';

const GROUPS: Record<string, CategoryId> = {
  'tees and tanks': 'tshirt', polos: 'polo', 'casual shirts': 'shirt', 'dress shirts': 'shirt', overshirts: 'shirt', pullovers: 'knitwear', cardigans: 'knitwear', sweatshirts: 'knitwear',
  'casual ow': 'jacket', 'functional ow': 'jacket', 'tailored ow': 'jacket', blazers: 'jacket', pants: 'trousers', sweatpants: 'trousers', shorts: 'shorts', 'swim bottoms': 'shorts',
};
/**
 * The shop's own subcategory tag says what a piece is. Its type does not ("Knit Tops" holds tees, polos and hoodies), and neither does a title with a
 * color such as "Trench Coat Khaki". Some pieces have no such tag: then the name counts, and after that the style number, where M-T is a men's tee.
 */
function kindOf(title: string | undefined, type: string | undefined, tags: string[]): CategoryId | null {
  const name = partsOf(title)[0]!;
  if (/\b(tank|sleeveless)\b/i.test(name)) return null;
  const group = tags.map((t) => /^subcategory: (.+)$/i.exec(t)?.[1]?.toLowerCase()).find(Boolean);
  const kind = group ? GROUPS[group] : undefined;
  if (/^denim$/i.test(type ?? '') && kind !== 'shorts') return categoryFrom(name) ?? (kind === 'trousers' ? 'jeans' : null);
  // Overshirts lie in two of the shop's groups.
  if ((kind === 'shirt' || kind === 'jacket') && /\b(overshirt|shirt jacket)\b/i.test(name)) return /\bjacket\b/i.test(name) ? 'jacket' : 'shirt';
  return kind ?? categoryFrom(name) ?? (tags.some((t) => /^style sku: m-t-/i.test(t)) ? 'tshirt' : null);
}
const tagsOf = (tags: string[] | string | undefined): string[] => (typeof tags === 'string' ? tags.split(',').map((t) => t.trim()) : tags ?? []);

const base = shopifyStore({
  id: 'everlane', label: 'Everlane', host: 'everlane.com', brand: 'Everlane',
  colourFrom: (p) => colourOf(p.title),
  charts: ($, sizes, p) => guideCharts($, sizes, p.title ?? '', kindOf(p.title, p.type, tagsOf(p.tags)) ?? undefined),
  lists: {
    at: 'www.everlane.com', currency: 'USD',
    collections: {
      tshirt: ['mens-archive-cotton-tees', 'mens-classic-tees', 'mens-tees-and-tanks', 'mens-tshirts'], polo: ['mens-polo-shirts'], shirt: ['mens-shirt-shop', 'mens-linen-shirts', 'mens-outerwear-coats'],
      knitwear: ['mens-textured-sweater-edit', 'mens-cashmere-sweaters', 'mens-sweatshirts-hoodies', 'mens-sweaters'], jacket: ['mens-outerwear-coats', 'mens-tailored-suiting', 'mens-shirt-shop'],
      trousers: ['mens-pants-new', 'mens-chinos-pants', 'mens-sweatpants'], jeans: ['mens-jeans'], shorts: ['mens-shorts'],
    },
    only: (p) => tagsOf(p.tags).includes('male') && kindOf(p.title, p.product_type, tagsOf(p.tags)) !== null,
    kind: (p) => kindOf(p.title, p.product_type, tagsOf(p.tags)),
  },
});

const everlane: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const p = base.parse(sources, url, fetchedAt);
    let data: ShopifyProduct = {};
    try { data = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct; } catch { /* no product file */ }
    const category = kindOf(data.title, data.type, tagsOf(data.tags));
    return category ? { ...p, category } : p;
  },
};
export default everlane;
