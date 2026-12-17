import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter, StoreLists } from '@/retailers/contract';
import { assemble, onHost, visibleText } from '@/retailers/shared';
import { NOT_A_GARMENT, categoryFrom, compositionFrom, plain, titleCase } from '@/server/import/facts';
import type { Availability, ParsedVariant } from '@/server/import/types';

const home = 'https://www.cutsclothing.com';
const handleOf = (url: URL) => /\/products\/([^/?#]+)/.exec(url.pathname)?.[1];
const SIZE = /-(XXS|XS|S|M|L|XL|XXL|XXXL|3XL|4XL)$/i;
const stock = (v: unknown): Availability => {
  const s = String(v ?? '').replace(/^.*\//, '');
  return s === 'InStock' ? 'in_stock' : s === 'OutOfStock' ? 'out_of_stock' : 'unknown';
};

interface Offer { availability?: string; price?: number | string; priceCurrency?: string; sku?: string; url?: string }
interface Product { '@type'?: string; name?: string; brand?: { name?: string }; image?: string[]; offers?: Offer[] }

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A zip neck is a sweater here, and a button-up is a shirt even when it is knitted. */
function garmentOf(name: string): CategoryId | null {
  const kind = categoryFrom(name);
  if (kind === 'jacket') return kind;
  if (/\bq-zip\b/i.test(name)) return 'knitwear';
  return /\bbutton[- ]?ups?\b/i.test(name) ? 'shirt' : kind ?? (/\bvest\b/i.test(name) ? 'jacket' : null);
}

/**
 * The listing page carries its products in the data of its own framework: one long list of values, where an object is written as {"_12": 34},
 * the key standing at place 12 and the value at 34. Places below zero mean nothing is there.
 */
function collectionOf(html: string): { products: Node[]; next: string | null } {
  const none = { products: [], next: null };
  const mark = 'streamController.enqueue(';
  const from = html.indexOf(mark);
  const to = html.indexOf('</script>', from);
  let values: unknown[];
  try {
    const text = JSON.parse(html.slice(from + mark.length, html.lastIndexOf('"', to) + 1)) as string;
    values = JSON.parse(text.split('\n')[0]!) as unknown[];
  } catch { return none; }
  if (from < 0 || !Array.isArray(values)) return none;
  const at = (i: unknown, depth: number): unknown => {
    const v = typeof i === 'number' && i >= 0 ? values[i] : null;
    if (Array.isArray(v)) return depth && typeof v[0] !== 'string' ? v.map((x) => at(x, depth - 1)) : [];
    return isNode(v) ? (depth ? Object.fromEntries(Object.entries(v).map(([k, x]) => [String(values[Number(k.slice(1))]), at(x, depth - 1)])) : {}) : v;
  };
  const top = at(0, 2);
  const routes = isNode(top) && isNode(top.loaderData) ? Object.keys(top.loaderData) : [];
  // Only the branch with the collection is opened. The rest of the page is several times larger.
  const branch = (i: number, key: string): number => {
    const v = values[i];
    return isNode(v) ? Number(Object.entries(v).find(([k]) => values[Number(k.slice(1))] === key)?.[1] ?? -1) : -1;
  };
  const route = routes.find((r) => r.includes('collections.$handle'));
  const list = route ? at(branch(branch(branch(branch(0, 'loaderData'), route), 'collection'), 'products'), 8) : null;
  if (!isNode(list) || !Array.isArray(list.nodes)) return none;
  const info = isNode(list.pageInfo) ? list.pageInfo : {};
  return { products: list.nodes.filter(isNode), next: info.hasNextPage === true && typeof info.endCursor === 'string' ? info.endCursor : null };
}

function pieceOf(p: Node, wanted: CategoryId): ListedPiece | null {
  const [title, handle] = [plain(p.title), plain(p.handle)];
  const name = title.split('|')[0]!.trim();
  const kind = garmentOf(name);
  if (!name || !/^[\w-]+$/.test(handle) || (kind ? kind !== wanted : NOT_A_GARMENT.test(`${name} ${plain(p.productType)}`))) return null;
  const colour = titleCase(plain(isNode(p.optionColor) ? p.optionColor.value : '', 80));
  const image = isNode(p.featuredImage) ? plain(p.featuredImage.url, 1000) : '';
  const description = plain(p.description, 4000);
  const composition = compositionFrom(description);
  const sold = isNode(p.variants) && Array.isArray(p.variants.nodes) ? p.variants.nodes.filter(isNode).slice(0, 60) : [];
  let currency = '';
  const variants = sold.map((v): ListedPiece['variants'][number] => {
    const options = (Array.isArray(v.selectedOptions) ? v.selectedOptions : []).filter(isNode);
    const option = (which: RegExp) => plain(options.find((o) => which.test(String(o.name)))?.value, 20).replace(/"$/, '');
    const price = isNode(v.price) ? Number(v.price.amount) : NaN;
    if (isNode(v.price)) currency ||= plain(v.price.currencyCode, 3);
    const length = option(/length|inseam/i);
    return {
      colour, size: option(/size|waist/i), ...(length ? { length } : {}), price: Number.isFinite(price) && price > 0 ? price : null,
      availability: v.availableForSale === true ? 'in_stock' : v.availableForSale === false ? 'out_of_stock' : 'unknown',
    };
  });
  return { url: `${home}/products/${handle}`, title, brand: 'Cuts', category: wanted, imageUrl: image.startsWith('https://') ? image : null, currency, ...(composition ? { composition } : {}), text: description.slice(0, 500), variants };
}

/** Each page shows 24 pieces and links to the next. These are the collections of each garment, with the number of pages to read. */
const COLLECTIONS: Partial<Record<CategoryId, [handle: string, pages: number][]>> = {
  tshirt: [['all-shirts', 3]], polo: [['polos', 3]], shirt: [['mens-button-ups', 2], ['all-outerwear', 1]], knitwear: [['sweatshirts-and-layers', 2], ['mens-sweaters', 1]],
  jacket: [['all-outerwear', 1]], trousers: [['pants-joggers', 2], ['sweatpants', 1]], shorts: [['all-shorts', 1]],
};
const lists: StoreLists = {
  categories: Object.keys(COLLECTIONS) as CategoryId[],
  async read(net, category) {
    const found = new Map<string, ListedPiece>();
    for (const [handle, pages] of COLLECTIONS[category] ?? []) {
      let next: string | null = null;
      for (let page = 0; page < pages && (!page || next); page++) {
        const { products, next: after }: ReturnType<typeof collectionOf> = collectionOf((await net.get(`${home}/collections/${handle}${next ? `?direction=next&cursor=${encodeURIComponent(next)}` : ''}`)).text);
        for (const p of products) {
          const x = pieceOf(p, category);
          if (x && !found.has(x.url)) found.set(x.url, x);
        }
        next = after;
      }
    }
    return [...found.values()];
  },
};

/** The shop runs its own storefront with no public product file, so the page's schema.org data is the source. */
const cuts: StoreAdapter = {
  id: 'cuts', label: 'Cuts', matches: onHost('cutsclothing.com'),
  canonical(url) {
    const handle = handleOf(url);
    return handle ? `${home}/products/${handle}` : `${home}${url.pathname}`;
  },
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    let product: Product = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const data = JSON.parse($(el).text()) as Product;
        if (data['@type'] === 'Product') product = data;
      } catch { /* not valid JSON, so not evidence */ }
    });
    const title = plain(product.name);
    const [name = '', tail = ''] = title.split(/\s*\|\s*/);
    const colour = titleCase(plain(tail.replace(/\s+(signature|classic|relaxed|slim|straight|athletic)[- ]fit\b.*$/i, '').replace(/\s+pyca\b.*$/i, ''), 80));
    const pack = /\b\d+[- ]?pack\b/i.test(title);
    const variants: ParsedVariant[] = (product.offers ?? []).slice(0, 100).map((o) => ({
      colour, size: SIZE.exec(plain(o.sku, 60))?.[1]?.toUpperCase() ?? '', price: Number.isFinite(Number(o.price)) && o.price !== undefined ? Number(o.price) : null,
      currency: plain(o.priceCurrency, 3).toUpperCase() || 'USD', availability: stock(o.availability), note: '',
      url: /^https:\/\/www\.cutsclothing\.com\/products\//.test(o.url ?? '') ? o.url! : url,
    }));
    const images = (product.image ?? []).filter((i) => i.startsWith('https://')).slice(0, 12);
    const text = visibleText($).slice(0, 4000);
    const notes = pack ? ['This is a multi-pack, not a single tee. The price is for the whole pack as listed.'] : [];
    if (variants.some((v) => !v.size)) notes.push('One listed option has no size in its stock code, so its size is left blank.');
    notes.push('No size chart was read for this product. Paste one here to use it.');
    return assemble({
      retailer: 'cuts', url, title, brand: 'Cuts', country: 'US', currency: 'USD', variants, fetchedAt, images, imageUrl: images[0] ?? null, notes,
      category: garmentOf(name) ?? undefined, fitText: plain(tail, 200),
    }, text, []);
  },
  lists,
};
export default cuts;
