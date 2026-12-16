import type { StoreAdapter } from '@/retailers/contract';
import { rowsOf } from '@/retailers/shared';
import { collectionLinks, shopifyStore } from '@/retailers/shopify';
import { parseChart } from '@/server/import/chart';

const base = shopifyStore({
  id: 'orlebarbrown', label: 'Orlebar Brown', host: 'orlebarbrown.com', brand: 'Orlebar Brown',
  charts: ($, sizes) => {
    // The page carries the same guide in inches and in centimeters. Only the centimeter one is read, and it is a body chart.
    const table = $('.ob-size-guide-template #tableCm table').first();
    return table.length ? [parseChart(rowsOf($, table.get(0)!), { unit: 'cm', kind: 'body', knownSizes: sizes, context: 'Body measurements, centimeters', reliability: 'retailer_generic' })] : [];
  },
});

export default { ...base, discover: (net, query) => collectionLinks(net, 'www.orlebarbrown.com', 't-shirts', query) } satisfies StoreAdapter;
