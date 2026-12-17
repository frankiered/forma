import type { CategoryId } from '@/domain/categories';
import { tagsOf } from '@/retailers/used/shop';
import { troveShop } from '@/retailers/used/trove';

const TOPS: [CategoryId, RegExp][] = [['jacket', /\bshirt jac\b/i], ['knitwear', /sweatshirt|hood(y|ie)|sweater/i], ['polo', /\bpolo\b/i], ['tshirt', /\b(t-shirt|tee)\b/i], ['shirt', /\bshirt\b/i]];

/** Carhartt's own second-hand shop. A "dungaree" there is any pair of work pants, and only one of denim is a pair of jeans. */
export default troveShop({
  id: 'carharttreworked', label: 'Carhartt Reworked', brand: 'Carhartt', at: 'reworked.carhartt.com', host: 'reworked.carhartt.com',
  collections: {
    shirt: ['mens-shirt-jacs-work-shirts', 'mens-flannels'], knitwear: ['mens-hoodies-sweatshirts'], jacket: ['mens-jackets-coats', 'mens-shirt-jacs-work-shirts', 'mens-flannels'],
    trousers: ['mens-pants'], jeans: ['mens-pants'], shorts: ['mens-pants'],
  },
  // New pieces with a small flaw.
  unworn: /factory seconds/i,
  kind(p) {
    const tags = tagsOf(p);
    const title = p.title ?? '';
    if (/\b(bibs?|coveralls?|(?<!waist )overalls?)\b/i.test(title)) return null;
    if (tags.includes('Outerwear')) return 'jacket';
    if (tags.includes('Bottoms')) return /\bshorts?\b/i.test(title) ? 'shorts' : /\b(denim|jeans?)\b/i.test(title) ? 'jeans' : 'trousers';
    return tags.includes('Tops') ? TOPS.find(([, re]) => re.test(title))?.[0] ?? null : null;
  },
});
