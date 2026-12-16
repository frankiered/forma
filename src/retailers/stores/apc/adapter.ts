import { shopifyStore } from '@/retailers/shopify';
import type { StoreAdapter } from '@/retailers/contract';
import { titleCase } from '@/server/import/facts';

const shopify = shopifyStore({ id: 'apc', label: 'A.P.C.', host: 'apc-us.com', brand: 'A.P.C.' });

/** The Color option reads "JAA - Khaki green": a three-letter code, then the name. */
const apc: StoreAdapter = {
  ...shopify,
  parse(sources, url, fetchedAt) {
    const product = shopify.parse(sources, url, fetchedAt);
    return {
      ...product,
      variants: product.variants.map((v) => {
        const m = /^([A-Za-z0-9]{3}) - (.+)$/.exec(v.colour);
        return m ? { ...v, colour: titleCase(m[2]!), colourCode: m[1]!.toUpperCase() } : v;
      }),
    };
  },
};
export default apc;
