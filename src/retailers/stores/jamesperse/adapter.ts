import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import { parseChart } from '@/server/import/chart';
import { plain } from '@/server/import/facts';

interface Guide { rows: string[][]; labels: Map<string, string> }

/** The chart has a men's and a women's table. The vendor on the product file says which one belongs to this product. */
function guideOf($: cheerio.CheerioAPI, vendor: string): Guide | null {
  const first = vendor.toLowerCase().split(/\W+/)[0];
  const table = first ? $('table').toArray().find((t) => plain($(t).prev().text()).toLowerCase().startsWith(first) && /body measurements/i.test($(t).prev().text())) : undefined;
  if (!table) return null;
  const labels = new Map<string, string>();
  const rows = $(table).find('tr').toArray().map((tr, i) => $(tr).find('th,td').toArray().map((cell, j) => {
    const text = $(cell).text().replace(/\s+/g, ' ').trim();
    // Sizes are numbered and lettered ("0 XS"). The number is what the product file calls the size.
    const size = i === 0 && j > 0 ? /^(\d+)\s+(\S+)$/.exec(text) : null;
    if (size) labels.set(size[1]!, size[2]!);
    return size ? size[1]! : i > 0 && j > 0 ? `${/([\d.]+)\s*cm/i.exec(text)?.[1] ?? ''} cm` : text;
  }));
  return { rows, labels };
}

const base = shopifyStore({
  id: 'jamesperse', label: 'James Perse', host: 'jamesperse.com', brand: 'James Perse',
  lists: {
    at: 'www.jamesperse.com', currency: 'USD', sizes: { '00': 'XXS', 0: 'XS', 1: 'S', 2: 'M', 3: 'L', 4: 'XL', 5: 'XXL' },
    collections: {
      tshirt: ['mens-short-sleeve-crew-neck-tee', 'mens-t-shirts'], polo: ['mens-polos'], shirt: ['mens-shirting'], knitwear: ['mens-sweaters-cashmere', 'mens-sweat-tops-sweat-bottoms'],
      jacket: ['mens-jackets-outerwear'], trousers: ['mens-pants-denim', 'mens-pants-track-pants-joggers'], jeans: ['mens-the-denim-collection', 'mens-denim-pants'], shorts: ['mens-shorts'],
    },
  },
  charts: ($, sizes, product: ShopifyProduct) => {
    const guide = guideOf($, plain(product.vendor));
    return guide ? [parseChart(guide.rows, { unit: 'cm', kind: 'body', knownSizes: sizes, context: 'General body measurements', reliability: 'retailer_generic' })] : [];
  },
});

const jamesperse: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const parsed = base.parse(sources, url, fetchedAt);
    const page = sources.find((s) => s.kind === 'page')?.text;
    let vendor = '';
    try { vendor = plain((JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct).vendor); } catch { /* no product file */ }
    const labels = page ? guideOf(cheerio.load(page), vendor)?.labels : undefined;
    if (!labels?.size) return parsed;
    const letter = (size: string) => labels.get(size) ?? size;
    return {
      ...parsed,
      variants: parsed.variants.map((v) => (labels.has(v.size) ? { ...v, size: letter(v.size), note: `Shop size ${v.size}` } : v)),
      bodyRanges: parsed.bodyRanges.map((b) => ({ ...b, size: letter(b.size) })),
    };
  },
};

export default jamesperse;
