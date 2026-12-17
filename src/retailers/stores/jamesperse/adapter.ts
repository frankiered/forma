import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { StoreAdapter } from '@/retailers/contract';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain } from '@/server/import/facts';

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

/** Titles end with the color, and a color called "Flannel" does not make a sweater a shirt. Without a garment in the name, the shop's type tells. */
function garmentOf(title: string, type: string): CategoryId | null {
  const named = categoryFrom(title.split(' - ')[0]!);
  if (named) return named;
  return / sleeve t$/i.test(type) ? 'tshirt' : /^sweat tops$/i.test(type) ? 'knitwear' : categoryFrom(type);
}

const base = shopifyStore({
  id: 'jamesperse', label: 'James Perse', host: 'jamesperse.com', brand: 'James Perse',
  lists: {
    // The chart on the page gives 0 to 5. It has no 00, but the size buttons say "00 / XXS".
    at: 'www.jamesperse.com', currency: 'USD', sizes: { '00': 'XXS', 0: 'XS', 1: 'S', 2: 'M', 3: 'L', 4: 'XL', 5: 'XXL' },
    kind: (product) => garmentOf(plain(product.title), plain(product.product_type)),
    // A few women's pieces, a blanket and gift sets of two garments lie in the men's collections.
    only: (product) => !/^(women|home)/i.test(product.vendor ?? '') && !/\b(track suit|lounge) gift set\b/i.test(product.title ?? ''),
    collections: {
      tshirt: ['mens-short-sleeve-crew-neck-tee', 'mens-t-shirts'], polo: ['mens-polos'], shirt: ['mens-shirting'], knitwear: ['mens-sweaters-cashmere', 'mens-sweat-tops-sweat-bottoms'],
      jacket: ['mens-jackets-outerwear', 'mens-the-denim-collection', 'mens-sweaters-cashmere'], trousers: ['mens-pants-denim', 'mens-pants-track-pants-joggers'], jeans: ['mens-the-denim-collection', 'mens-denim-pants'], shorts: ['mens-shorts'],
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
    const read = base.parse(sources, url, fetchedAt);
    const page = sources.find((s) => s.kind === 'page')?.text;
    let file: ShopifyProduct = {};
    try { file = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct; } catch { /* no product file */ }
    const garment = garmentOf(plain(file.title), plain(file.type));
    const parsed = garment ? { ...read, category: garment, notes: read.notes.filter((n) => !/not clear/.test(n)) } : read;
    const labels = page ? guideOf(cheerio.load(page), plain(file.vendor))?.labels : undefined;
    if (!labels?.size) return parsed;
    // The chart leaves out 00, which the size buttons call XXS.
    if (!labels.has('00')) labels.set('00', 'XXS');
    const letter = (size: string) => labels.get(size) ?? size;
    return {
      ...parsed,
      variants: parsed.variants.map((v) => (labels.has(v.size) ? { ...v, size: letter(v.size), note: `Shop size ${v.size}` } : v)),
      bodyRanges: parsed.bodyRanges.map((b) => ({ ...b, size: letter(b.size) })),
    };
  },
};

export default jamesperse;
