import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import { NOT_A_GARMENT, categoryFrom, compositionFrom, gtinFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';
import type { ListedPiece, PageSource, StoreAdapter, StoreLists } from './contract';
import { assemble, onHost, sizesOf, tableCharts } from './shared';

interface ShopifyVariant { id?: number; option1?: string | null; option2?: string | null; option3?: string | null; price?: number; available?: boolean; barcode?: string | null; sku?: string | null }
export interface ShopifyProduct {
  title?: string; vendor?: string; type?: string; description?: string; images?: string[]; tags?: string[] | string;
  options?: ({ name?: string } | string)[]; variants?: ShopifyVariant[];
}
interface Options {
  id: string; label: string; host: string;
  /** When the shop sells only its own brand. Otherwise the vendor on the product is used. */
  brand?: string;
  /** For shops that keep color in the title, such as "Crew Tee - Navy", in their tags, or at the end of the stock number. */
  colourFrom?: (product: ShopifyProduct) => string;
  /** For size guides that are not ordinary tables. */
  charts?: (page: cheerio.CheerioAPI, sizes: string[], product: ShopifyProduct) => ReturnType<typeof tableCharts>;
  lists?: ShopifyLists;
}
export interface ShopifyLists {
  /** Host that answers with the list. Product addresses start with it too, so it has to be the one that `canonical` keeps. */
  at: string;
  /** The lists give prices without a currency. Set this only after comparing a price with the product's own page. */
  currency: string;
  /** Handles of the men's collections for each garment. */
  collections: Partial<Record<CategoryId, string[]>>;
  /** The shop's own size names in ordinary ones, such as 2 for M. */
  sizes?: Record<string, string>;
  /** Leaves out what does not belong, such as clothes for women in a mixed collection. */
  only?: (product: ListedProduct) => boolean;
  /** The garment by the shop's own types or tags, where words in a title mislead. Null leaves it to the words. */
  kind?: (product: ListedProduct) => CategoryId | null;
  /** The garment's own numbers, for a shop that writes them in the description. `text` ends after 500 characters, and the numbers often stand behind that. */
  chart?: (product: ListedProduct, category: CategoryId) => ListedPiece['chart'];
}
/** A product in a collection's public file. It differs from the file of a single product: prices are text, and pictures are objects. */
export interface ListedProduct {
  title?: string; handle?: string; vendor?: string; product_type?: string; tags?: string[] | string; body_html?: string;
  images?: { src?: string }[]; options?: { name?: string }[];
  variants?: { option1?: string | null; option2?: string | null; option3?: string | null; price?: string; available?: boolean; sku?: string | null; featured_image?: { src?: string } | null }[];
}

/** The product file gives prices without a currency. Only the page says which market the shop is showing this visitor. */
function market(html: string, $: cheerio.CheerioAPI, url: string): { currency: string; country: string } {
  const currency = /Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"([A-Z]{3})"/.exec(html)?.[1] ?? /^[A-Z]{3}$/.exec($('meta[property="og:price:currency"]').attr('content') ?? '')?.[0] ?? linkedProduct($, url)?.variants.find((v) => v.currency)?.currency ?? '';
  return { currency, country: /Shopify\.country\s*=\s*"([A-Z]{2})"/.exec(html)?.[1] ?? (currency === 'USD' ? 'US' : '') };
}

/**
 * A shop with several countries may show a visitor the page of one and answer the plain address of the price file with another's. The amounts are then in
 * other money than the page says. The page names the folder it belongs to, and the price file has to come from the same one.
 */
function otherCountry(html: string, url: string): boolean {
  const root = /Shopify\.routes\.root\s*=\s*"([^"]{1,40})"/.exec(html)?.[1]?.replace(/\\/g, '');
  return !!root && root.replace(/\/?$/, '/') !== `${new URL(url).pathname.split('/products/')[0]}/`;
}

const handleOf = (url: URL) => /\/products\/([^/?#]+)/.exec(url.pathname)?.[1]?.replace(/\.(js|json)$/, '');

const MOST_LISTED = 150;
const MOST_VARIANTS = 60;
const optionOf = (names: string[], v: { option1?: string | null; option2?: string | null; option3?: string | null }, name: RegExp): string => {
  const i = names.findIndex((n) => name.test(n));
  return i < 0 ? '' : plain([v.option1, v.option2, v.option3][i] ?? '', 80);
};

/** Undefined for a page in place of the file, such as a check for robots. */
function productsIn(text: string): ListedProduct[] | undefined {
  try {
    const { products } = JSON.parse(text) as { products?: ListedProduct[] };
    return Array.isArray(products) ? products : undefined;
  } catch {
    return undefined;
  }
}

/** Whole collections from their public product files: name, price, color, size, stock and picture, with one request for each collection. */
function shopifyLists(o: Options, l: ShopifyLists): StoreLists {
  const everything = Object.values(l.collections).flat();
  /** `alone`: the collection holds nothing but this garment, so a piece that does not say what it is belongs to it. */
  function piece(p: ListedProduct, wanted: CategoryId, alone: boolean): ListedPiece | null {
    if (!p.handle || !/^[\p{L}\d_-]+$/u.test(p.handle) || o.lists?.only?.(p) === false) return null;
    const [title, type] = [plain(p.title), plain(p.product_type)];
    const kind = l.kind?.(p) ?? categoryFrom(title) ?? categoryFrom(type);
    if (!title || (kind ? kind !== wanted : !alone || NOT_A_GARMENT.test(`${title} ${type}`))) return null;
    const names = (p.options ?? []).map((x) => (x.name ?? '').toLowerCase());
    const description = plain(p.body_html, 4000);
    const composition = compositionFrom(description);
    const named = o.colourFrom ? plain(o.colourFrom({ title: p.title, vendor: p.vendor, type: p.product_type, tags: p.tags, variants: p.variants?.map(({ sku }) => ({ sku })) }), 80) : '';
    const picture = (src = '') => (src.startsWith('//') ? `https:${src}` : src.startsWith('https://') ? src : null);
    const imageUrl = picture(p.images?.[0]?.src);
    const colourOf = (v: NonNullable<ListedProduct['variants']>[number]) => titleCase(optionOf(names, v, /colou?r|shade/) || named);
    const shown = new Map<string, string>();
    for (const v of p.variants ?? []) {
      const [colour, src] = [colourOf(v), picture(v.featured_image?.src)];
      if (colour && src && !shown.has(colour)) shown.set(colour, src);
    }
    const chart = l.chart?.(p, wanted);
    return {
      url: `https://${l.at}/products/${p.handle}`, title, brand: o.brand ?? plain(p.vendor, 80), category: wanted, imageUrl, ...(shown.size > 1 ? { pictures: [...shown].slice(0, 20).map(([colour, src]) => ({ colour, imageUrl: src })) } : {}), currency: l.currency, ...(composition ? { composition } : {}), text: [type, description].filter(Boolean).join('. ').slice(0, 500),
      variants: (p.variants ?? []).slice(0, MOST_VARIANTS).map((v) => {
        const length = optionOf(names, v, /length|inseam|fit/).slice(0, 20);
        const size = optionOf(names, v, /size|waist/).slice(0, 20);
        return {
          colour: colourOf(v), size: l.sizes?.[size] ?? size, ...(length ? { length } : {}),
          price: Number.isFinite(Number(v.price)) && Number(v.price) > 0 ? Number(v.price) : null, availability: v.available === true ? 'in_stock' as const : v.available === false ? 'out_of_stock' as const : 'unknown' as const,
        };
      }),
      ...(chart ? { chart } : {}),
    };
  }
  return {
    categories: Object.keys(l.collections) as CategoryId[],
    async read(net, category, missed) {
      const found = new Map<string, ListedPiece>();
      const handles = l.collections[category] ?? [];
      let problem: unknown;
      let answered = false;
      for (const handle of handles) {
        let products: ListedProduct[] | undefined;
        try {
          const file = await net.get(`https://${l.at}/collections/${handle}/products.json?limit=${MOST_LISTED}`, { types: /json|html/i });
          products = productsIn(file.text);
          if (!products) missed?.('A part of the list could not be understood.');
        } catch (error) {
          // A collection that was renamed or is busy. The others still count.
          problem ??= error;
        }
        if (!products) continue;
        answered = true;
        const alone = everything.filter((h) => h === handle).length === 1;
        for (const p of products) {
          const x = piece(p, category, alone);
          if (x && !found.has(x.url)) found.set(x.url, x);
        }
      }
      problem ??= new FetchProblem('bad_type', 'The list could not be understood.');
      if (handles.length && !answered) throw problem;
      return [...found.values()];
    },
  };
}

/** Most independent shops run on Shopify, which publishes a small public file for each product beside its page. */
export function shopifyStore(o: Options): StoreAdapter {
  return {
    id: o.id, label: o.label, matches: onHost(o.host),
    ...(o.lists ? { lists: shopifyLists(o, o.lists) } : {}),
    canonical(url) {
      const handle = handleOf(url);
      return handle ? `https://${url.host}/products/${handle}` : `https://${url.host}${url.pathname}`;
    },
    chosen(url, product) {
      const id = url.searchParams.get('variant');
      const v = id && product.variants.find((x) => x.url.endsWith(`?variant=${id}`));
      return v ? { colour: v.colour, size: v.size } : null;
    },
    async read(net, url, { light, fresh }) {
      if (!handleOf(new URL(url))) throw new FetchProblem('not_found', 'That link is not a product page. Open the product itself.');
      const file = await net.get(`${url}.js`, { fresh, types: /json|javascript/i });
      const sources: PageSource[] = [{ url, text: file.text, kind: 'data' }];
      if (!light) {
        try {
          sources.push({ url, text: (await net.get(url, { fresh })).text, kind: 'page' });
        } catch (error) {
          // The product is still useful without its size chart.
          if (!(error instanceof FetchProblem) || error.code === 'rate_limited') throw error;
        }
      }
      return sources;
    },
    parse(sources, url, fetchedAt) {
      const html = sources.find((s) => s.kind !== 'data')?.text ?? '';
      const $ = cheerio.load(html);
      const { currency, country } = market(html, $, url);
      const foreign = otherCountry(html, url);
      let data: ShopifyProduct = {};
      try {
        data = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct;
      } catch { /* not a product file, so there is no title and nothing is claimed */ }
      const names = (data.options ?? []).map((x) => (typeof x === 'string' ? x : x.name ?? '').toLowerCase());
      const pick = (v: ShopifyVariant, name: RegExp) => {
        const i = names.findIndex((n) => name.test(n));
        return i < 0 ? '' : plain([v.option1, v.option2, v.option3][i] ?? '', 80);
      };
      const variants: ParsedVariant[] = (data.variants ?? []).slice(0, 400).map((v) => ({
        colour: titleCase(pick(v, /colou?r|shade/) || (o.colourFrom ? plain(o.colourFrom(data), 80) : '')), size: pick(v, /size|waist/).slice(0, 20),
        price: currency && !foreign && typeof v.price === 'number' ? v.price / 100 : null, currency, availability: v.available === true ? 'in_stock' : v.available === false ? 'out_of_stock' : 'unknown',
        note: '', url: v.id ? `${url}?variant=${v.id}` : url,
        ...(gtinFrom(v.barcode) ? { gtin: gtinFrom(v.barcode) } : {}), ...(pick(v, /length|inseam|fit/) ? { length: pick(v, /length|inseam|fit/) } : {}),
      }));
      const title = plain(data.title);
      const text = plain(data.description, 4000);
      const images = (data.images ?? []).map((i) => (i.startsWith('//') ? `https:${i}` : i)).filter((i) => i.startsWith('https://')).slice(0, 12);
      const sizes = sizesOf(variants);
      return assemble({
        retailer: o.id, url, title, brand: o.brand ?? plain(data.vendor, 80), country, currency, variants, notes: !variants.length ? [] : foreign ? ['The shop showed the page of another country than its price file, so the price was left out.'] : currency ? [] : ['The shop did not say which currency its price is in, so the price was left out.'], fetchedAt, images, imageUrl: images[0] ?? null,
        category: categoryFrom(title) ?? categoryFrom(plain(data.type)) ?? undefined, fitText: text.slice(0, 400),
      }, text, o.charts ? o.charts($, sizes, data) : tableCharts($, sizes, title));
    },
  };
}
