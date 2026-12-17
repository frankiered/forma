import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { shopifyStore, type ListedProduct, type ShopifyProduct } from '@/retailers/shopify';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';

/** Tags name the color by its group ("Blue") and often once more closely ("Navy"). The closer name wins. */
const GROUPS = ['Black', 'White', 'Grey', 'Blue', 'Green', 'Beige', 'Brown', 'Red', 'Pink', 'Purple', 'Yellow', 'Orange', 'Multi'];
const SHADE = /\b(navy|black|white|ivory|charcoal|gr[ae]y|blue|indigo|green|olive|beige|khaki|tan|natural|brown|burgundy|red|pink|mauve)\b/i;
function taggedColour(tags: string[]): string {
  const group = tags.find((t) => GROUPS.includes(t));
  return group ? tags.find((t) => t !== group && SHADE.test(t)) ?? group : '';
}

/** Pants carry waist and inseam in one size ("32/30"), and suits a length letter ("40R"). */
const LENGTHS: Record<string, string> = { S: 'Short', R: 'Regular', L: 'Long' };
function sized<T extends { size: string; length?: string }>(v: T): T {
  const m = /^(\d{2})(?:\/(\d{2})|([SRL]))$/.exec(v.size);
  return m ? { ...v, size: m[1]!, length: m[2] ?? LENGTHS[m[3]!]! } : v;
}

const TYPES: Record<string, CategoryId> = {
  'men-tees & tanks': 'tshirt', 'men-shirts & tops': 'shirt', 'men-sweaters': 'knitwear', 'men-sweatshirts': 'knitwear', 'men-outerwear': 'jacket', 'men-blazers & suiting': 'jacket', 'men-pants': 'trousers', 'men-shorts': 'shorts',
};
/** One big list holds every top, and titles such as "Merino Crew" do not name the garment. Some pieces have no type either, and those are left out. */
function kindOf({ title = '', product_type = '' }: ListedProduct): CategoryId | null {
  if (/\btank\b/i.test(title)) return null;
  return categoryFrom(title) ?? (/\bcrew(neck)?\b/i.test(title) ? 'knitwear' : /\bhenley\b/i.test(title) ? 'tshirt' : TYPES[product_type.toLowerCase()] ?? null);
}

/**
 * The description gives the garment's own numbers for one size: `Slim fit with a 31" inseam, 13.75" leg opening; based on a size 32`.
 * They stay with that size, because the shop says nothing about the others. Leg openings and knees are written all the way around.
 */
function chartOf(p: ListedProduct): ListedPiece['chart'] {
  const html = p.body_html ?? '';
  const end = html.search(/based on an? (size )?\w/i);
  if (end < 0) return undefined;
  const words = plain(html.slice(Math.max(0, html.lastIndexOf('with a', end), end - 300), end + 60), 400);
  const found = /^(.*?)[\s;:,]*based on an? (?:size )?(\w{1,4})\b/i.exec(words.slice(Math.max(0, words.search(/with an? .*based on/i))));
  if (!found) return undefined;
  const size = sized<{ size: string; length?: string }>({ size: found[2]!.toUpperCase() }).size;
  if (!p.variants?.some((v) => sized<{ size: string; length?: string }>({ size: v.option1 ?? '' }).size === size)) return undefined;
  const numbers = [...found[1]!.matchAll(/(\d+(?:\.\d+)?(?:\s+\d\/\d|\s*[¼½¾⅛⅜⅝⅞])?)\s*["”″]?\s*([a-z][a-z -]*)/gi)].map((m) => [m[2]!.trim(), m[1]!] as const);
  if (!numbers.length) return undefined;
  return { rows: [['Size', ...numbers.map(([name]) => name[0]!.toUpperCase() + name.slice(1))], [size, ...numbers.map(([, n]) => `${n} in`)]], about: `Garment measurements, for one size, and widths as the garment circumference. The shop writes: ${found[0]}` };
}

const shop = shopifyStore({
  id: 'clubmonaco', label: 'Club Monaco', host: 'clubmonaco.com', brand: 'Club Monaco',
  colourFrom: (p) => taggedColour([p.tags ?? []].flat()),
  lists: {
    at: 'www.clubmonaco.com', currency: 'USD',
    collections: {
      tshirt: ['mens-t-shirts', 'mens-tees-shirts-sweaters'], polo: ['mens-polo-shirts', 'mens-tees-shirts-sweaters'], shirt: ['mens-shirts', 'mens-tees-shirts-sweaters'],
      knitwear: ['mens-sweaters', 'mens-sweatshirts-loungewear', 'mens-tees-shirts-sweaters'], jacket: ['mens-jackets-coats', 'mens-blazers-suiting', 'mens-tees-shirts-sweaters'],
      trousers: ['mens-pants', 'mens-blazers-suiting'], jeans: ['mens-denim-jeans', 'mens-pants'], shorts: ['mens-shorts', 'mens-tees-shirts-sweaters'],
    },
    // Style numbers of men's clothes start with 795 and those of women's with 295. A women's coat was seen in the men's list.
    only: (p) => /-795\d{6}(-|$)/.test(p.handle ?? '') && kindOf(p) !== null,
    kind: kindOf,
    chart: chartOf,
  },
});

/** The color of the product group, as the page's schema.org data states it. */
function pageColour(html: string): string {
  const $ = cheerio.load(html);
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const node = JSON.parse($(el).text()) as { color?: unknown };
      if (typeof node.color === 'string' && node.color.trim()) return titleCase(plain(node.color, 80));
    } catch { /* not valid JSON, so not evidence */ }
  }
  return '';
}

/** Each color has its own page. The page's schema.org data names it best, and the tags of the product file stand in. */
const clubMonaco: StoreAdapter = {
  ...shop,
  lists: {
    categories: shop.lists!.categories,
    read: async (net, category) => (await shop.lists!.read(net, category)).map((p) => ({ ...p, variants: p.variants.map(sized) })),
  },
  parse(sources, url, fetchedAt) {
    const product = shop.parse(sources, url, fetchedAt);
    let file: ShopifyProduct = {};
    try { file = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct; } catch { /* no product file */ }
    const page = sources.find((s) => s.kind === 'page');
    const colour = page ? pageColour(page.text) : '';
    const category = kindOf({ title: file.title, product_type: file.type }) ?? product.category;
    const told = chartOf({ body_html: file.description, variants: file.variants as ListedProduct['variants'] });
    const own = told ? parseChart(told.rows, { category, context: told.about, reliability: 'retailer_product' }).measurements : [];
    const label = (size: string) => { const s = sized<{ size: string; length?: string }>({ size }); return s.length ? `${s.size} ${s.length}` : s.size; };
    return {
      ...product, category, variants: product.variants.map((v) => sized(colour ? { ...v, colour } : v)),
      measurements: product.measurements.length ? product.measurements.map((m) => ({ ...m, size: label(m.size) })) : own, bodyRanges: product.bodyRanges.map((b) => ({ ...b, size: label(b.size) })),
    };
  },
};

export default clubMonaco;
