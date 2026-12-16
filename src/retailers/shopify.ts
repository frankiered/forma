import * as cheerio from 'cheerio';
import { categoryFrom, gtinFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem, type Net } from '@/server/net/problem';
import type { ShoppingQuery } from '@/server/search/query';
import type { Candidate, PageSource, StoreAdapter } from './contract';
import { assemble, onHost, sizesOf, tableCharts } from './shared';

interface ShopifyVariant { id?: number; option1?: string | null; option2?: string | null; option3?: string | null; price?: number; available?: boolean; barcode?: string | null }
export interface ShopifyProduct {
  title?: string; vendor?: string; type?: string; description?: string; images?: string[];
  options?: ({ name?: string } | string)[]; variants?: ShopifyVariant[];
}
interface Options {
  id: string; label: string; host: string;
  /** When the shop sells only its own brand. Otherwise the vendor on the product is used. */
  brand?: string;
  /** For shops that keep color in the title, such as "Crew Tee - Navy". */
  colourFrom?: (product: ShopifyProduct) => string;
  /** For size guides that are not ordinary tables. */
  charts?: (page: cheerio.CheerioAPI, sizes: string[], product: ShopifyProduct) => ReturnType<typeof tableCharts>;
}

/** The product file gives prices without a currency. Only the page says which market the shop is showing this visitor. */
function market(html: string, $: cheerio.CheerioAPI, url: string): { currency: string; country: string } {
  const currency = /Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"([A-Z]{3})"/.exec(html)?.[1] ?? /^[A-Z]{3}$/.exec($('meta[property="og:price:currency"]').attr('content') ?? '')?.[0] ?? linkedProduct($, url)?.variants.find((v) => v.currency)?.currency ?? '';
  return { currency, country: /Shopify\.country\s*=\s*"([A-Z]{2})"/.exec(html)?.[1] ?? (currency === 'USD' ? 'US' : '') };
}

const handleOf = (url: URL) => /\/products\/([^/?#]+)/.exec(url.pathname)?.[1]?.replace(/\.(js|json)$/, '');

/** Most independent shops run on Shopify, which publishes a small public file for each product beside its page. */
export function shopifyStore(o: Options): StoreAdapter {
  return {
    id: o.id, label: o.label, matches: onHost(o.host),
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
        price: currency && typeof v.price === 'number' ? v.price / 100 : null, currency, availability: v.available === true ? 'in_stock' : v.available === false ? 'out_of_stock' : 'unknown',
        note: '', url: v.id ? `${url}?variant=${v.id}` : url,
        ...(gtinFrom(v.barcode) ? { gtin: gtinFrom(v.barcode) } : {}), ...(pick(v, /length|inseam|fit/) ? { length: pick(v, /length|inseam|fit/) } : {}),
      }));
      const title = plain(data.title);
      const text = plain(data.description, 4000);
      const images = (data.images ?? []).map((i) => (i.startsWith('//') ? `https:${i}` : i)).filter((i) => i.startsWith('https://')).slice(0, 12);
      const sizes = sizesOf(variants);
      return assemble({
        retailer: o.id, url, title, brand: o.brand ?? plain(data.vendor, 80), country, currency, variants, notes: currency || !variants.length ? [] : ['The shop did not say which currency its price is in, so the price was left out.'], fetchedAt, images, imageUrl: images[0] ?? null,
        category: categoryFrom(title) ?? categoryFrom(plain(data.type)) ?? undefined, fitText: text.slice(0, 400),
      }, text, (o.charts ?? tableCharts)($, sizes, data));
    },
  };
}

/** Product links from a collection's public product file. One request, links only. */
export async function collectionLinks(net: Net, host: string, collection: string, query: ShoppingQuery): Promise<Candidate[]> {
  if (query.category !== 'tshirt') return [];
  const file = await net.get(`https://${host}/collections/${collection}/products.json?limit=30`, { types: /json/i });
  let products: { handle?: string; title?: string }[] = [];
  try {
    products = (JSON.parse(file.text) as { products?: typeof products }).products ?? [];
  } catch { /* not a product list, so nothing is offered */ }
  return products.flatMap((p) => (p.handle && /^[\w-]+$/.test(p.handle) ? [{ url: `https://${host}/products/${p.handle}`, title: plain(p.title, 120) }] : []));
}
