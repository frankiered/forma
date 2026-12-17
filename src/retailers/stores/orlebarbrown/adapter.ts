import type { StoreAdapter } from '@/retailers/contract';
import { rowsOf } from '@/retailers/shared';
import { shopifyStore } from '@/retailers/shopify';
import { parseChart } from '@/server/import/chart';
import { categoryFrom } from '@/server/import/facts';

/** The US storefront. Without this path the files answer in pounds while the page shows dollars, and nothing in the files says so. */
const US = 'orlebarbrown.com/en-us';

const base = shopifyStore({
  id: 'orlebarbrown', label: 'Orlebar Brown', host: 'orlebarbrown.com', brand: 'Orlebar Brown',
  lists: {
    at: US, currency: 'USD',
    collections: {
      tshirt: ['t-shirts'], polo: ['polo-shirts'], shirt: ['shirts'], knitwear: ['knitwear', 'sweats'], jacket: ['jackets-outerwear'], trousers: ['trousers', 'sweats'],
      shorts: ['day-shorts', 'mens-drawstring-swim-shorts', 'sweats'],
    },
    // The title is only the name of the model, such as "Wallace". The type describes the piece.
    kind: (product) => (/\bknit(ted)? shirt\b/i.test(product.product_type ?? '') ? 'shirt' : categoryFrom(product.product_type ?? '')),
    only: (product) => !/\bonesie\b/i.test(product.product_type ?? ''),
  },
  charts: ($, sizes) => {
    // The page carries the same guide in inches and in centimeters. Only the centimeter one is read, and it is a body chart.
    const table = $('.ob-size-guide-template #tableCm table').first();
    return table.length ? [parseChart(rowsOf($, table.get(0)!), { unit: 'cm', kind: 'body', knownSizes: sizes, context: 'Body measurements, centimeters', reliability: 'retailer_generic' })] : [];
  },
});

const orlebarBrown: StoreAdapter = {
  ...base,
  canonical(url) {
    const handle = /\/products\/([^/?#]+)/.exec(url.pathname)?.[1]?.replace(/\.(js|json)$/, '');
    return handle ? `https://${US}/products/${handle}` : base.canonical(url);
  },
};

export default orlebarBrown;
