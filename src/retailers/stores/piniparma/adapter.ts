import type { StoreAdapter } from '@/retailers/contract';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import { plain } from '@/server/import/facts';

const COLOUR = /^(?:(?:light|dark|navy|sky|royal|ice|off|dusty|pale|powder)[ -])?(?:black|white|blue|navy|grey|gray|beige|green|brown|red|burgundy|pink|cream|ecru|sand|olive|khaki|yellow|orange|purple|taupe|bordeaux|anthracite|charcoal|ivory|camel|petrol|mint|aqua|rust|lilac)\b/i;

const shop = shopifyStore({
  id: 'piniparma', label: 'Pini Parma', host: 'piniparma.com', brand: 'Pini Parma',
  // The shop has no color option, so a leading color word in the title is all there is.
  colourFrom: (product) => COLOUR.exec(plain(product.title))?.[0] ?? '',
});

/** Sizes read "XS / 42 (IT-EU)/ 32 (US-UK)". The letter is the size. The shop's own numbers stay in the note. */
const piniParma: StoreAdapter = {
  ...shop,
  parse(sources, url, fetchedAt) {
    const product = shop.parse(sources, url, fetchedAt);
    let data: ShopifyProduct = {};
    try {
      data = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct;
    } catch { /* shop.parse already found nothing to claim */ }
    const ids = (data.variants ?? []).map((v) => ({ id: String(v.id ?? ''), label: plain(v.option1, 80), barcode: v.barcode ?? '' }));
    return {
      ...product,
      variants: product.variants.map((v) => {
        const own = ids.find((x) => x.id && v.url.endsWith(`?variant=${x.id}`));
        const [letter, ...rest] = (own?.label ?? v.size).split('/').map((s) => s.trim());
        // The barcode on this shop is the tail of the variant number, not a registered code.
        const { gtin, ...kept } = v;
        const real = gtin && own && !own.id.endsWith(own.barcode);
        return { ...kept, size: letter ?? v.size, note: rest.length ? `Shop size: ${rest.join(' / ')}` : v.note, ...(real ? { gtin } : {}) };
      }),
    };
  },
};

/** One request: the t-shirt collection file. Links only. */
piniParma.discover = async (net) => {
  const file = await net.get('https://www.piniparma.com/collections/t-shirts/products.json?limit=30', { types: /json/i });
  let products: { handle?: string; title?: string }[] = [];
  try {
    products = (JSON.parse(file.text) as { products?: typeof products }).products ?? [];
  } catch { /* not a product list, so nothing is offered */ }
  return products
    .filter((p) => p.handle && /^[\w-]+$/.test(p.handle) && /\bt-?shirts?\b|\btees?\b/i.test(p.title ?? ''))
    .slice(0, 12).map((p) => ({ url: `https://www.piniparma.com/products/${p.handle}`, title: plain(p.title, 120) }));
};

export default piniParma;
