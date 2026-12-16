import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost } from '@/retailers/shared';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';

const home = 'https://www.jcrew.com';
const TEES = /\/p\/mens\/categories\/clothing\/tshirts-and-polos\/t-shirts\/[a-z0-9-]+\/[A-Z0-9]{4,8}/g;

interface Sku { colorCode?: string; colorName?: string; sizeCode?: string; size?: string; orderable?: boolean; price?: { amount?: number } }
interface Item { productName?: string; fit?: string; productDescriptionRomance?: string; productDescriptionTech?: string[]; skus?: Record<string, Sku> }
interface State { props?: { initialState?: { products?: { productsByProductCode?: Record<string, Item> } } } }

/** Sizes come from the page's embedded product data. The shop's size chart module is closed to automated reading by its robots file. */
const jcrew: StoreAdapter = {
  id: 'jcrew', label: 'J.Crew', matches: onHost('jcrew.com'),
  canonical: (url) => `https://${url.host}${url.pathname.replace(/\/$/, '')}`,
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    let item: Item = {};
    try {
      const state = JSON.parse($('script#__NEXT_DATA__').text() || '{}') as State;
      const code = new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '';
      item = state.props?.initialState?.products?.productsByProductCode?.[code] ?? {};
    } catch { /* not product data, so nothing is claimed */ }
    const variants: ParsedVariant[] = Object.values(item.skus ?? {}).slice(0, 400).map((s) => {
      const tall = /-T$/.test(plain(s.sizeCode, 12));
      return {
        colour: titleCase(plain(s.colorName, 80)), size: plain(s.sizeCode, 12).replace(/-T$/, ''), price: typeof s.price?.amount === 'number' ? s.price.amount : null, currency: 'USD',
        availability: s.orderable === true ? 'in_stock' : s.orderable === false ? 'out_of_stock' : 'unknown', note: '', url,
        ...(s.colorCode ? { colourCode: plain(s.colorCode, 20) } : {}), ...(tall ? { length: 'Tall' } : {}),
      };
    });
    const title = plain(item.productName);
    const text = plain(`${(item.productDescriptionTech ?? []).join(' ')} ${cheerio.load(item.productDescriptionRomance ?? '').text()}`, 3000);
    const notes = title ? ['The shop keeps its size chart in a module that automated reading is not permitted to open, so no size chart was read. Paste one here to use it.'] : [];
    return assemble({
      retailer: 'jcrew', url, title, brand: 'J.Crew', country: 'US', currency: 'USD', variants, fetchedAt, notes, category: categoryFrom(title) ?? undefined,
      fitText: item.fit ? `${item.fit} fit` : '',
    }, text, []);
  },
  /** One listing request. Product links only, men's T-shirts. */
  async discover(net) {
    const page = await net.get(`${home}/plp/mens/categories/clothing/tshirts-and-polos`);
    const found = new Map<string, Candidate>();
    for (const path of page.text.match(TEES) ?? []) {
      const url = `${home}${path}`;
      if (!found.has(url)) found.set(url, { url, title: titleCase(path.split('/').at(-2)!.replace(/-/g, ' ')) });
    }
    return [...found.values()].slice(0, 24);
  },
};
export default jcrew;
