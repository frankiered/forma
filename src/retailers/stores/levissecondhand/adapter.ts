import { tagsOf } from '@/retailers/used/shop';
import { troveShop } from '@/retailers/used/trove';

/** Levi's own second-hand shop. It sells jeans, shorts and jackets only. */
export default troveShop({
  id: 'levissecondhand', label: "Levi's SecondHand", brand: "Levi's", at: 'secondhand.levi.com', host: 'secondhand.levi.com',
  collections: { jeans: ['jeans', ['jeans', 2], 'levis-authorized-vintage'], jacket: ['jean-jackets', 'levis-authorized-vintage'], shorts: ['shorts', 'levis-authorized-vintage'] },
  kind(p) {
    const tags = tagsOf(p);
    if (/\boveralls?\b/i.test(p.title ?? '')) return null;
    return tags.includes('Shorts') ? 'shorts' : tags.includes('Jackets & Truckers') ? 'jacket' : tags.includes('Jeans') ? 'jeans' : null;
  },
});
