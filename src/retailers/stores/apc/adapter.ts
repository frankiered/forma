import type { CategoryId } from '@/domain/categories';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import type { StoreAdapter } from '@/retailers/contract';
import { titleCase } from '@/server/import/facts';

/** The shop's own types. Its titles describe the piece at length, so "Trucker Sweater" would read as a jacket. */
const TYPES: Record<string, CategoryId> = { 't-shirts': 'tshirt', shirts: 'shirt', knitwear: 'knitwear', sweatshirts: 'knitwear', jackets: 'jacket', outerwear: 'jacket', jeans: 'jeans', pants: 'trousers', shorts: 'shorts' };
function kindOf(type = '', title = ''): CategoryId | null {
  const kind = TYPES[type.toLowerCase()] ?? null;
  if ((kind === 'tshirt' || kind === 'shirt' || kind === 'knitwear') && /\bpolo\b/i.test(title)) return 'polo';
  return kind === 'jacket' && /\bovershirt\b/i.test(title) && !/\bjacket\b/i.test(title) ? 'shirt' : kind;
}

const shopify = shopifyStore({
  id: 'apc', label: 'A.P.C.', host: 'apc-us.com', brand: 'A.P.C.',
  lists: {
    at: 'www.apc-us.com', currency: 'USD',
    collections: {
      tshirt: ['men-t-shirts-polos', 'surplus-men-tops'], polo: ['men-t-shirts-polos', 'men-knitwear-cardigans', 'surplus-men-tops'], shirt: ['men-shirts-overshirts', 'men-coats-jackets', 'surplus-men-tops'],
      knitwear: ['men-knitwear-cardigans', 'men-sweatshirts', 'surplus-men-tops'], jacket: ['men-coats-jackets', 'surplus-men-tops'],
      trousers: ['men-pants-shorts', 'surplus-men-bottoms'], jeans: ['men-jeans', 'surplus-men-bottoms'], shorts: ['men-shorts', 'men-pants-shorts', 'surplus-men-bottoms'],
    },
    only: (p) => [p.tags ?? []].flat().includes('Gender:Male'),
    kind: (p) => kindOf(p.product_type, p.title),
  },
});

/** The Color option reads "JAA - Khaki green": a three-letter code, then the name. */
function colourOf(text: string): { colour: string; colourCode?: string } {
  const m = /^([A-Za-z0-9]{3}) - (.+)$/.exec(text);
  return m ? { colour: titleCase(m[2]!), colourCode: m[1]!.toUpperCase() } : { colour: text };
}

const apc: StoreAdapter = {
  ...shopify,
  lists: {
    categories: shopify.lists!.categories,
    read: async (net, category) => (await shopify.lists!.read(net, category)).map((p) => ({
      ...p, variants: p.variants.map((v) => ({ ...v, colour: colourOf(v.colour).colour })), ...(p.pictures ? { pictures: p.pictures.map((x) => ({ ...x, colour: colourOf(x.colour).colour })) } : {}),
    })),
  },
  parse(sources, url, fetchedAt) {
    const product = shopify.parse(sources, url, fetchedAt);
    let file: ShopifyProduct = {};
    try { file = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct; } catch { /* no product file */ }
    return { ...product, category: kindOf(file.type, file.title) ?? product.category, variants: product.variants.map((v) => ({ ...v, ...colourOf(v.colour) })) };
  },
};
export default apc;
