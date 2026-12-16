import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';

const home = 'https://www.abercrombie.com';
const MARKER = 'window["APOLLO_STATE__product-mfe-web-service-ProductPageFrontend-config"]';
const PRODUCT = /\/shop\/us\/p\/[a-z0-9-]+-\d+/g;

interface Prices { list?: { offerPriceUSD?: number } }
interface Sku { productId?: string; sizePrimary?: string; sizeSecondary?: string | null; inventoryStatus?: string; prices?: Prices }
interface Item {
  productId?: string; productName?: string; swatchName?: string; webItemNumber?: string; fabricDetails?: string; longDescription?: string; hasGarmentMeasurements?: boolean;
  garmentMeasurements?: { baseMeasurementSize?: string; baseShoulderToHemMeasurement?: string | null; baseSleeveLengthMeasurement?: string | null };
  imageSet?: { prod?: { mainImageSrc?: string }[] };
}
interface State { productId?: string; CACHE?: { ROOT_QUERY?: Record<string, { collection?: { products?: Item[]; skus?: Sku[] } }> } }

const clean = (size: string | null | undefined, suffix: string) => plain(size, 20).replace(new RegExp(`_${suffix}$`), '');

/** Every color of a style is in the page's embedded state, with a stock status for each size. The size chart itself is not on the page. */
const abercrombie: StoreAdapter = {
  id: 'abercrombie', label: 'Abercrombie & Fitch', matches: onHost('abercrombie.com'),
  canonical: (url) => `https://${url.host}${url.pathname.replace(/\/$/, '')}`,
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    let state: State = {};
    const script = $('script').toArray().map((s) => $(s).text()).find((t) => t.includes(MARKER));
    try {
      if (script) state = JSON.parse(script.slice(script.indexOf('{', script.indexOf(MARKER)), script.lastIndexOf('}') + 1)) as State;
    } catch { /* not product data, so nothing is claimed */ }
    const collection = Object.entries(state.CACHE?.ROOT_QUERY ?? {}).find(([key]) => key.startsWith('collection('))?.[1].collection;
    const products = collection?.products ?? [];
    const own = products.find((p) => p.productId === state.productId) ?? products[0];
    // Other colors of the same style share the collection number in front of the item number.
    const family = (p: Item) => `${p.webItemNumber?.split('/')[0] ?? ''}|${p.productName ?? ''}`;
    const colours = products.filter((p) => own && family(p) === family(own));
    const variants: ParsedVariant[] = colours.flatMap((c) => (collection?.skus ?? []).filter((s) => s.productId === c.productId).map((s): ParsedVariant => {
      const amount = s.prices?.list?.offerPriceUSD;
      const length = clean(s.sizeSecondary, 's');
      return {
        colour: titleCase(plain(c.swatchName, 80)), size: clean(s.sizePrimary, 'p'), price: typeof amount === 'number' ? amount : null, currency: 'USD',
        availability: s.inventoryStatus === 'Available' ? 'in_stock' : s.inventoryStatus === 'Unavailable' ? 'out_of_stock' : 'unknown', note: '', url,
        ...(length ? { length } : {}),
      };
    })).slice(0, 400);
    const title = plain(own?.productName);
    const text = plain(`${own?.fabricDetails ?? ''}. ${own?.longDescription ?? ''}`, 3000);
    const garment = own?.garmentMeasurements;
    const rows = [['Size', ...(garment?.baseShoulderToHemMeasurement ? ['Shoulder to hem'] : []), ...(garment?.baseSleeveLengthMeasurement ? ['Sleeve length'] : [])],
      [garment?.baseMeasurementSize ?? '', ...[garment?.baseShoulderToHemMeasurement, garment?.baseSleeveLengthMeasurement].filter((v): v is string => !!v)]];
    const charts = own?.hasGarmentMeasurements && garment?.baseMeasurementSize && rows[0]!.length > 1
      ? [parseChart(rows, { context: 'Garment measurements laid flat, in inches', kind: 'garment_flat', unit: 'in', reliability: 'retailer_product' })] : [];
    const images = (own?.imageSet?.prod ?? []).map((i) => plain(i.mainImageSrc, 500)).filter((i) => i.startsWith('https://'));
    const notes = title ? [`The shop lists garment measurements for size ${garment?.baseMeasurementSize ?? 'M'} only, and its full size chart is not on the page. Paste the chart here to use it.`] : [];
    return assemble({
      retailer: 'abercrombie', url, title, brand: 'Abercrombie & Fitch', country: 'US', currency: 'USD', variants, fetchedAt, notes, images, imageUrl: images[0] ?? null,
      category: categoryFrom(title) ?? undefined,
    }, text, charts);
  },
  /** One listing request. Product links only. */
  async discover(net) {
    const page = await net.get(`${home}/shop/us/mens-t-shirts-tops`);
    const found = new Map<string, Candidate>();
    for (const path of page.text.match(PRODUCT) ?? []) {
      const url = `${home}${path}`;
      if (!found.has(url)) found.set(url, { url, title: titleCase(path.split('/').at(-1)!.replace(/-\d+$/, '').replace(/-/g, ' ')) });
    }
    return [...found.values()].slice(0, 24);
  },
};
export default abercrombie;
