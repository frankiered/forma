import type { CategoryId } from '@/domain/categories';
import { categoryFrom, compositionFrom, excerptOf, COMPOSITION, plain } from '@/server/import/facts';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import type { StoreAdapter } from '@/retailers/contract';

/** Pieces for everyone carry both sizes, as "S MEN/M WOMEN". */
const UNISEX: Record<string, string> = Object.fromEntries(['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'].map((size, i, all) => [`${size} MEN/${all[i + 1] ?? '4XL'} WOMEN`, size]));

/** Most tees are only called "Crewneck Short Sleeve", and one list holds tees, polos and shirts. Null leaves it to the words of the title. */
function kindOf(title = '', type = ''): CategoryId | null {
  if (!/^men:tops:/i.test(type)) return null;
  return /1\/4 zip|with hood/i.test(title) ? 'knitwear' : categoryFrom(title) ?? 'tshirt';
}

const base = shopifyStore({
  id: 'alo', label: 'Alo', host: 'aloyoga.com',
  lists: {
    at: 'www.aloyoga.com', currency: 'USD', sizes: UNISEX,
    collections: {
      tshirt: ['short-sleeves', 'mens-long-sleeves', 'tees-tanks'], polo: ['short-sleeves', 'mens-sweaters', 'tees-tanks'], shirt: ['short-sleeves', 'mens-long-sleeves', 'mens-jackets'],
      knitwear: ['mens-sweaters', 'mens-sweatshirts-hoodies', 'mens-sale-jackets'], jacket: ['mens-jackets', 'mens-sale-jackets'],
      trousers: ['mens-pants', 'mens-sweatpants', 'mens-sale-bottoms'], shorts: ['mens-shorts', 'mens-sale-bottoms'],
    },
    // Types read "Men:Tops:Short Sleeves". Women's clothes say "Women", and accessories have neither.
    only: (p) => /^men:/i.test(p.product_type ?? '') && !/:tanks?$/i.test(p.product_type ?? ''),
    kind: (p) => kindOf(p.title, p.product_type),
  },
});

/** The page keeps its fabric line in a small data object, as `"fabrication":"...\n94% Polyester, 6% Elastane\n..."`. */
function fabricLine(page: string): string {
  const raw = /"fabrication":("(?:[^"\\]|\\.)*")/.exec(page)?.[1];
  if (!raw) return '';
  try {
    return String(JSON.parse(raw));
  } catch {
    return '';
  }
}

const alo: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const read = base.parse(sources, url, fetchedAt);
    let file: ShopifyProduct = {};
    try { file = JSON.parse(sources.find((s) => s.kind === 'data')?.text ?? '{}') as ShopifyProduct; } catch { /* no product file */ }
    const product = { ...read, category: kindOf(file.title, file.type) ?? read.category, variants: read.variants.map((v) => ({ ...v, size: UNISEX[v.size] ?? v.size })) };
    if (product.composition) return product;
    const line = fabricLine(sources.find((s) => s.kind === 'page')?.text ?? '');
    const composition = compositionFrom(line);
    if (!composition) return product;
    return { ...product, composition, evidence: [...product.evidence, { field: 'composition', value: composition, excerpt: plain(excerptOf(line, COMPOSITION) || composition, 300), reliability: 'retailer_product' }] };
  },
};

export default alo;
