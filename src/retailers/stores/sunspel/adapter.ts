import type { StoreAdapter } from '@/retailers/contract';
import { rowsOf } from '@/retailers/shared';
import { collectionLinks, shopifyStore } from '@/retailers/shopify';
import { parseChart } from '@/server/import/chart';

/** The size guide says which unit its tables use. Without that, nothing is read from them. */
const base = shopifyStore({
  id: 'sunspel', label: 'Sunspel', host: 'sunspel.com', brand: 'Sunspel',
  // Products have no color option. The title ends with the color: "Men's Classic T-shirt in White".
  colourFrom: (product) => / in ([^,]+)$/.exec(product.title ?? '')?.[1] ?? '',
  charts: ($, sizes) => {
    const conversion = $('size-guide').first().attr('data-conversion') ?? '';
    const unit = /^cent/i.test(conversion) ? 'cm' : /^inch/i.test(conversion) ? 'in' : undefined;
    const read = (name: string, kind: 'garment_flat' | 'body') => $(`[data-size-guide-el="${name}"] table`).toArray().slice(0, 1).map((table) =>
      parseChart(rowsOf($, table), { unit, kind, knownSizes: sizes, context: kind === 'body' ? 'Body measurements' : 'Product measurements', reliability: kind === 'body' ? 'retailer_generic' : 'retailer_product' }));
    return [...read('garment', 'garment_flat'), ...read('body', 'body')];
  },
});

/** The US storefront quotes dollars. The other storefronts quote pounds or euros from the same product file. */
const sunspel: StoreAdapter = {
  ...base,
  canonical: (url) => base.canonical(new URL(`https://us.sunspel.com${url.pathname}`)),
  discover: (net, query) => collectionLinks(net, 'us.sunspel.com', 'mens-tshirts', query),
};

export default sunspel;
