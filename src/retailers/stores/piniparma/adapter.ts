import type { StoreAdapter } from '@/retailers/contract';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import { plain } from '@/server/import/facts';

const COLOUR = /^(?:(?:light|dark|navy|sky|royal|ice|off|dusty|pale|powder)[ -])?(?:black|white|blue|navy|grey|gray|beige|green|brown|red|burgundy|pink|cream|ecru|sand|olive|khaki|yellow|orange|purple|taupe|bordeaux|anthracite|charcoal|ivory|camel|petrol|mint|aqua|rust|lilac)\b/i;

const shop = shopifyStore({
  id: 'piniparma', label: 'Pini Parma', host: 'piniparma.com', brand: 'Pini Parma',
  // The shop has no color option, so a leading color word in the title is all there is.
  colourFrom: (product) => COLOUR.exec(plain(product.title))?.[0] ?? '',
  lists: {
    at: 'www.piniparma.com', currency: 'EUR',
    collections: {
      tshirt: ['t-shirts'], polo: ['polos'], shirt: ['shirts', 'outerwear'], knitwear: ['knitwear'], jacket: ['jackets', 'outerwear'], trousers: ['trousers', 'knitwear'], jeans: ['jeans'], shorts: ['shorts'],
    },
  },
});

/**
 * Knitwear reads "XS / 42 (IT-EU)/ 32 (US-UK)", and the letter is the size. Jackets and trousers have numbers only, "48 (IT) / 42(FR) / 32(UK-US)",
 * and there the US one is taken. Shirts read "39 / 15 1/2", the collar in centimeters first.
 */
function sizeOf(label: string): string {
  const first = label.split('/')[0]!.trim();
  const us = /(\d{2})\s*\((?:US-UK|UK-US)\)/.exec(label)?.[1];
  return us && !/^\d?X*[SML]$/.test(first) ? `US ${us}` : first;
}

const MOST = 150;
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
        const label = own?.label ?? v.size;
        // The barcode on this shop is the tail of the variant number, not a registered code.
        const { gtin, ...kept } = v;
        const real = gtin && own && !own.id.endsWith(own.barcode);
        return { ...kept, size: sizeOf(label), note: label.includes('/') ? `Shop size: ${label}` : v.note, ...(real ? { gtin } : {}) };
      }),
    };
  },
  lists: {
    categories: shop.lists!.categories,
    async read(net, category) {
      // The whole size name is needed to find the US number, so it is made short before the list is read.
      const short = (text: string) => text.replace(/"option1":("(?:[^"\\]|\\.)*")/g, (_, name: string) => `"option1":${JSON.stringify(sizeOf(JSON.parse(name) as string))}`);
      const pieces = await shop.lists!.read({ ...net, get: async (url, options) => { const file = await net.get(url, options); return { ...file, text: short(file.text) }; } }, category);
      return pieces.slice(0, MOST);
    },
  },
};

export default piniParma;
