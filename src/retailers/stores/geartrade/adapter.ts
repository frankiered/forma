import type { CategoryId } from '@/domain/categories';
import { tagsOf, usedShop } from '@/retailers/used/shop';
import { plain, titleCase } from '@/server/import/facts';
import type { ListedProduct } from '@/retailers/shopify';

/** The shop's own types, such as "Men's Casual Pants". A jacket collection there also holds hoodies and a snow suit. */
const KIND: [CategoryId, RegExp][] = [
  ['polo', /polo/i], ['tshirt', /t-shirt/i], ['knitwear', /hoodie|sweater/i], ['shirt', /shirts?\b(?! and jackets)/i], ['jeans', /denim pants/i], ['shorts', /shorts|swim trunks/i], ['trousers', /casual pants/i],
  ['jacket', /jackets?|vests?|shells?\b|coats?/i],
];
const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The vendor is the shop itself. The maker stands in a tag such as "Brand:the-north-face", and its proper spelling begins the title. */
function maker(p: ListedProduct): string {
  const slug = tagsOf(p).find((t) => /^brand:/i.test(t))?.slice(6) ?? '';
  const words = plain(p.title).split(' ');
  for (let n = 1; slug && n <= words.length; n++) if (letters(words.slice(0, n).join('')) === letters(slug)) return words.slice(0, n).join(' ');
  return titleCase(slug.replace(/-/g, ' '));
}

/** Used outdoor clothes. The state stands in the text: "This UnNew X is in Good condition". */
export default usedShop({
  id: 'geartrade', label: 'Geartrade', at: 'www.geartrade.com', host: 'geartrade.com', currency: 'USD', oneOff: true,
  collections: {
    tshirt: ['mens-t-shirts-short-sleeve'], polo: ['mens-polo-shirts'], shirt: ['mens-button-down-long-sleeve-shirts'], knitwear: ['mens-sweaters', 'mens-hoodies'], jacket: ['mens-jackets'],
    trousers: ['mens-casual-pants'], jeans: ['mens-denim-pants', 'mens-casual-pants'], shorts: ['mens-shorts'],
  },
  about(p) {
    const tags = tagsOf(p);
    const title = p.title ?? '';
    const kind = KIND.find(([, re]) => re.test(p.product_type ?? ''))?.[0];
    const category = kind === 'trousers' && /\bjeans?\b/i.test(title) ? 'jeans' : kind;
    if (!category || /one-piece/i.test(p.product_type ?? '') || tags.some((t) => /^(boys|girls)$/i.test(t)) || (tags.includes('Womens') && !/\bmen's\b/i.test(title))) return null;
    const said = /\bis in (?:an? )?(?:un)?(new with tags|new|excellent|very good|good|fair|poor|sample) condition/i.exec(plain(p.body_html, 4000))?.[1]?.toLowerCase() ?? '';
    const condition = /^new/.test(said) ? 'new' as const : 'used' as const;
    // A sales sample was shown to buyers and not worn, which is neither new nor used.
    return { category, brand: maker(p), state: said.replace(/^./, (c) => c.toUpperCase()), ...(said && said !== 'sample' ? { condition } : {}) };
  },
});
