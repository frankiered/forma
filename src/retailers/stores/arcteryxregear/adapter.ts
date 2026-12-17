import type { CategoryId } from '@/domain/categories';
import { tagsOf } from '@/retailers/used/shop';
import { troveShop } from '@/retailers/used/trove';
import type { ListedProduct } from '@/retailers/shopify';
import { plain } from '@/server/import/facts';

/** The brand calls a tee a shirt too, so the name and the one line of description decide together. What neither settles is left out. */
function top(p: ListedProduct): CategoryId | null {
  const words = `${p.title}. ${plain(p.body_html, 400)}`;
  if (/\btank\b/i.test(words)) return null;
  if (/\bpolo\b/i.test(words)) return 'polo';
  if (/\bhood(y|ie)\b/i.test(p.title ?? '')) return 'knitwear';
  if (/\bzip\b/i.test(p.title ?? '')) return null;
  if (/\b(overshirt|snap|button|collared|woven)\b/i.test(words)) return 'shirt';
  return /\b(tee|t-shirt|crew|logo)\b/i.test(words) ? 'tshirt' : null;
}

/** Arc'teryx's own second-hand shop. Women's pieces fill half of each collection, so more is asked for at once. */
export default troveShop({
  id: 'arcteryxregear', label: "Arc'teryx ReGEAR", brand: "Arc'teryx", at: 'www.resale.arcteryx.com', host: 'resale.arcteryx.com', limit: 250,
  collections: { tshirt: ['shirts-tops'], polo: ['shirts-tops'], shirt: ['shirts-tops'], knitwear: ['fleece', 'shirts-tops'], jacket: ['shell-jackets', 'fleece'], trousers: ['pants'], shorts: ['shorts'] },
  kind(p) {
    const tags = tagsOf(p);
    const title = p.title ?? '';
    if (/\bbibs?\b/i.test(title)) return null;
    if (tags.includes('Shell Jackets')) return 'jacket';
    if (tags.includes('Fleece')) return /\b(jacket|coat|vest)\b/i.test(title) ? 'jacket' : 'knitwear';
    if (tags.includes('Pants')) return 'trousers';
    if (tags.includes('Shorts')) return 'shorts';
    return tags.includes('Shirts and Tops') ? top(p) : null;
  },
});
