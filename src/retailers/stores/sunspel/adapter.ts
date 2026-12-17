import type { CategoryId } from '@/domain/categories';
import type { StoreAdapter } from '@/retailers/contract';
import { rowsOf } from '@/retailers/shared';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import { parseChart } from '@/server/import/chart';
import { categoryFrom } from '@/server/import/facts';

/**
 * The shop's own type, such as "Mens T-Shirt". Its titles write "T‑shirt" with a special hyphen now and then, which reads as a shirt.
 * The type for knitwear also covers polos and blazers, so there the title decides.
 */
const garmentOf = (type: string | undefined): CategoryId | null => (type && !/knitwear|loopback/i.test(type) ? categoryFrom(type) : null);

/** The size guide says which unit its tables use. Without that, nothing is read from them. */
const base = shopifyStore({
  id: 'sunspel', label: 'Sunspel', host: 'sunspel.com', brand: 'Sunspel',
  // Products have no color option. The title ends with the color: "Men's Classic T-shirt in White".
  colourFrom: (product) => / in ([^,]+)$/.exec(product.title ?? '')?.[1] ?? '',
  lists: {
    at: 'us.sunspel.com', currency: 'USD',
    collections: {
      tshirt: ['mens-tshirts'], polo: ['mens-polo-shirts', 'mens-knitted-polo-shirts'], shirt: ['mens-shirts'], knitwear: ['mens-sweats-sweatshirts', 'mens-knitwear'],
      jacket: ['mens-outerwear'], trousers: ['mens-trousers'], shorts: ['mens-shorts', 'mens-swimwear'],
    },
    kind: (product) => garmentOf(product.product_type),
  },
  charts: ($, sizes) => {
    const conversion = $('size-guide').first().attr('data-conversion') ?? '';
    const unit = /^cent/i.test(conversion) ? 'cm' : /^inch/i.test(conversion) ? 'in' : undefined;
    const read = (name: string, kind: 'garment_flat' | 'body') => $(`[data-size-guide-el="${name}"] table`).toArray().slice(0, 1).map((table) =>
      parseChart(rowsOf($, table), { unit, kind, knownSizes: sizes, context: kind === 'body' ? 'Body measurements' : 'Product measurements', reliability: kind === 'body' ? 'retailer_generic' : 'retailer_product' }));
    return [...read('garment', 'garment_flat'), ...read('body', 'body')];
  },
});

/** Chinos are sold as "32/34": the waist, then the inside leg. */
function legs<T extends { size: string; length?: string }>(v: T): T {
  const [, waist, leg] = /^(\d{2})\/(\d{2})$/.exec(v.size) ?? [];
  return waist && leg ? { ...v, size: waist, length: leg } : v;
}

const MOST = 150;
/** The US storefront quotes dollars. The other storefronts quote pounds or euros from the same product file. */
const sunspel: StoreAdapter = {
  ...base,
  canonical: (url) => base.canonical(new URL(`https://us.sunspel.com${url.pathname}`)),
  parse(sources, url, fetchedAt) {
    const product = base.parse(sources, url, fetchedAt);
    let type: string | undefined;
    try {
      type = (JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct).type;
    } catch { /* base.parse already found nothing to claim */ }
    return { ...product, category: garmentOf(type) ?? product.category, variants: product.variants.map(legs) };
  },
  lists: {
    categories: base.lists!.categories,
    read: async (net, category) => (await base.lists!.read(net, category)).slice(0, MOST).map((p) => ({ ...p, variants: p.variants.map(legs) })),
  },
};

export default sunspel;
