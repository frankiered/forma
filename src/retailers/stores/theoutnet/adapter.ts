import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';

const HOME = 'https://www.theoutnet.com';
const TOPS = `${HOME}/en-us/collections/men-clothing-tops`;

/** The shop's offers name their size and colour only in the offer address, e.g. `?Shirt+Size=M&Color=Black`. */
function fromAddress(address: string, key: RegExp): string {
  try {
    for (const [name, value] of new URL(address).searchParams) if (key.test(name)) return plain(value, 40);
  } catch { /* an unreadable address names nothing */ }
  return '';
}

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One variant per offer in the page's Product data. The shared reader drops the offer address, which is where this shop puts the size. */
function offersOf($: cheerio.CheerioAPI, pageUrl: string): ParsedVariant[] {
  const products: Node[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data: unknown = JSON.parse($(el).text());
      for (const n of Array.isArray(data) ? data : [data]) if (isNode(n) && n['@type'] === 'Product') products.push(n);
    } catch { /* not valid JSON, so not evidence */ }
  });
  const offers = [products[0]?.offers].flat().filter(isNode).slice(0, 100);
  return offers.map((o) => {
    const address = plain(o.url, 1000);
    const price = typeof o.price === 'number' && o.price >= 0 && o.price < 100_000 ? o.price : null;
    const stock = String(o.availability ?? '').replace(/^.*\//, '');
    return {
      colour: titleCase(fromAddress(address, /colou?r/i)), size: fromAddress(address, /size/i).slice(0, 20), price, currency: plain(o.priceCurrency, 3).toUpperCase(),
      availability: /^(InStock|LimitedAvailability)$/.test(stock) ? 'in_stock' : /^(OutOfStock|SoldOut)$/.test(stock) ? 'out_of_stock' : 'unknown', note: '', url: pageUrl,
    };
  });
}

/** Sells men's and women's designer goods at reduced prices. The goods are new. */
const theOutnet: StoreAdapter = {
  id: 'theoutnet', label: 'THE OUTNET', matches: onHost('theoutnet.com'), canonical: withoutQuery,
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  async discover(net) {
    const page = await net.get(TOPS, {});
    // The listing carries its products as data inside the page, as "/products/<handle>", not as ordinary links.
    const seen = new Set<string>();
    for (const m of page.text.matchAll(/(?<![\w/.-])\/products\/([a-z0-9-]{3,120})(?![\w-])/g)) {
      if (/(^|-)(t-shirt|tee|tshirt)(-|$)/.test(m[1]!)) seen.add(`${HOME}/en-us/products/${m[1]}`);
    }
    return [...seen].slice(0, 30).map((url) => ({ url, title: titleCase(url.split('/').at(-1)!.replace(/-/g, ' ')) }));
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = offersOf($, url);
    const title = linked?.name || plain($('h1').first().text());
    return assemble({
      retailer: 'theoutnet', url, title, brand: linked?.brand ?? '', country: /^\/[a-z]{2}-([a-z]{2})\//.exec(new URL(url).pathname)?.[1]?.toUpperCase() ?? '',
      composition: linked?.composition, imageUrl: linked?.image ?? null, variants, fetchedAt, condition: 'new', category: categoryFrom(title) ?? undefined,
      fitText: '',
    }, linked?.description ?? '', []);
  },
};

export default theOutnet;
