import * as cheerio from 'cheerio';
import type { PageSource, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost } from '@/retailers/shared';
import { plain, titleCase } from '@/server/import/facts';
import type { Availability, ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const text = (v: unknown, max = 200) => plain(typeof v === 'string' ? v : '', max);
const idOf = (url: URL) => /\/products\/(E\d+-\d+)/.exec(url.pathname)?.[1];

/** The product the page carries in its own state, for the id in the address. */
function productOf(page: string, id: string): Json | null {
  const $ = cheerio.load(page);
  const script = $('script').toArray().map((s) => $(s).text()).find((t) => t.includes('__PRELOADED_STATE__'));
  if (!script) return null;
  try {
    const state = JSON.parse(script.slice(script.indexOf('=', script.indexOf('__PRELOADED_STATE__')) + 1).trim().replace(/;$/, '')) as Json;
    const entities = (state.entity as Json | undefined)?.pdpEntity;
    const entry = isObject(entities) ? Object.entries(entities).find(([key]) => key.startsWith(`${id}-`))?.[1] : undefined;
    const product = isObject(entry) ? entry.product : undefined;
    return isObject(product) && product.productId === id ? product : null;
  } catch {
    return null;
  }
}

const stockOf = (status: unknown): Availability => (status === 'IN_STOCK' ? 'in_stock' : status === 'STOCK_OUT' || status === 'OUT_OF_STOCK' ? 'out_of_stock' : 'unknown');
const home = (url: URL) => `https://${url.host}/${url.pathname.split('/').slice(1, 3).join('/')}`;

/** Reads the product page state, and the shop's own public stock file that the page itself loads. */
const uniqlo: StoreAdapter = {
  id: 'uniqlo', label: 'Uniqlo', matches: onHost('uniqlo.com'),
  canonical(url) {
    const id = idOf(url);
    return id ? `${home(url)}/products/${id}` : `https://${url.host}${url.pathname}`;
  },
  async read(net, url, { light, fresh }) {
    const u = new URL(url);
    const id = idOf(u);
    if (!id) throw new FetchProblem('not_found', 'That link is not a product page. Open the product itself.');
    const page = await net.get(url, { fresh });
    const sources: PageSource[] = [{ url, text: page.text, kind: 'page' }];
    const group = text(productOf(page.text, id)?.priceGroup, 10);
    if (!light && group) {
      try {
        const [, country, language] = u.pathname.split('/');
        const stock = await net.get(`https://${u.host}/${country}/api/commerce/v5/${language}/products/${id}/price-groups/${group}/l2s?withPrices=true&withStocks=true&includePreviousPrice=false&httpFailure=true`, { fresh });
        sources.push({ url, text: stock.text, kind: 'data' });
      } catch (error) {
        // The product is still useful without stock by size.
        if (!(error instanceof FetchProblem) || error.code === 'rate_limited') throw error;
      }
    }
    return sources;
  },
  parse(sources, url, fetchedAt) {
    const id = idOf(new URL(url)) ?? '';
    const product = productOf(sources.find((s) => s.kind === 'page')?.text ?? '', id);
    const notes: string[] = [];
    if (!product) return assemble({ retailer: 'uniqlo', url, title: '', brand: 'Uniqlo', variants: [], fetchedAt, notes: ['No product data was found on the page.'] }, '', []);

    let file: { l2s?: unknown; stocks?: unknown; prices?: unknown } = {};
    try {
      const parsed = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as { result?: typeof file };
      if (isObject(parsed.result)) file = parsed.result;
    } catch { /* no stock file, so stock stays unknown */ }
    const stocks = isObject(file.stocks) ? file.stocks : {};
    const prices = isObject(file.prices) ? file.prices : {};
    const l2s = list(file.l2s);

    const base = (product.prices as Json | undefined)?.base as Json | undefined;
    const listPrice = typeof base?.value === 'number' ? base.value : null;
    const currency = text((base?.currency as Json | undefined)?.code, 3).toUpperCase();
    const names = list(product.colors).map((c) => ({ code: text(c.displayCode, 4), name: titleCase(text(c.name, 40)) }));
    const colourName = (code: string) => {
      const found = names.find((n) => n.code === code);
      return !found ? code : names.filter((n) => n.name === found.name).length > 1 ? `${found.name} ${code}` : found.name;
    };
    const sizes = list(product.sizes).map((s) => ({ code: text(s.displayCode, 4), name: text(s.name, 20) }));

    const variants: ParsedVariant[] = names.flatMap((c) => sizes.map((s) => {
      const l2 = l2s.find((x) => (x.color as Json | undefined)?.displayCode === c.code && (x.size as Json | undefined)?.displayCode === s.code);
      const key = text(l2?.l2Id, 20);
      const price = prices[key] as Json | undefined;
      const shown = (price?.promo as Json | null | undefined)?.value ?? (price?.base as Json | undefined)?.value;
      return {
        colour: colourName(c.code), size: s.name, colourCode: c.code, url, currency,
        price: typeof shown === 'number' ? shown : listPrice,
        availability: key ? stockOf((stocks[key] as Json | undefined)?.statusCode) : 'unknown',
        note: key ? '' : 'The shop did not list this color and size in its stock file.',
      };
    }));
    if (!sources.some((s) => s.kind === 'data')) notes.push('Stock by size was not read, so availability is unknown.');
    notes.push('Uniqlo publishes its garment size chart only on a size page that its robots.txt asks tools not to read, so there are no garment measurements.');

    const detail = text(product.designDetail, 400).replace(/\s*- /g, '; ').replace(/^; /, '');
    const image = text(Object.values(((product.images as Json | undefined)?.main as Json | undefined) ?? {}).map((i) => (isObject(i) ? i.image : '')).find((i) => typeof i === 'string' && i.startsWith('https://')), 1000);
    return assemble({
      retailer: 'uniqlo', url, title: text(product.name), brand: 'Uniqlo', currency, variants, fetchedAt, notes, imageUrl: image || null,
      composition: text(String(product.composition ?? '').split(/<br\s*\/?>/i)[0], 200), fitText: plain(`${text(product.shortDescription, 300)} ${detail}`, 400),
    }, `${text(product.name)}. ${text(product.shortDescription, 300)} ${detail}`, []);
  },
};

export default uniqlo;
