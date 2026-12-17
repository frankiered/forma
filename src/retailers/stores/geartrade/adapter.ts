import type { CategoryId } from '@/domain/categories';
import { optionOf, saysNumbers, tagsOf, usedShop, usedSize } from '@/retailers/used/shop';
import { linesOf } from '@/retailers/used/tape';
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

const FIT = /\b(fits?|fitted|sizes?|sizing|stretch\w*|elastic\w*|boxy|relaxed|slim|loose|oversized|shr[aiu]nk\w*|tailored|tapered)\b/i;
/** The page begins with a long advertisement. What is said of this one piece stands below it: what is wrong with it, and a list of facts. The fit comes first, so that no list cuts it off. */
function ownWords(body: string | undefined): { words: string; size: string } {
  const lines = linesOf(body, 6000).split('¶').map((x) => x.replace(/^[\s-]+/, '').trim()).filter((x) => /[a-z]/i.test(x));
  const from = lines.findIndex((x) => /^TECH SPECS$/i.test(x));
  const wrong = lines.findIndex((x) => /following damages were observed:$/i.test(x));
  const facts = from < 0 ? [] : lines.slice(from + 1).filter((x) => !/^(brand|model):/i.test(x));
  const faults = wrong < 0 ? [] : lines.slice(wrong + 1, from < 0 ? undefined : from).filter((x) => !/following damages were observed:$/i.test(x));
  const size = facts.map((x) => /^size:\s*(?:estimated (?:to be )?(?:an? )?)?(.{1,20})$/i.exec(x)?.[1]).find(Boolean) ?? '';
  const kept = facts.filter((x) => !saysNumbers(x) && !/^size:/i.test(x));
  const start = lines.slice(0, lines.findIndex((x) => /^PRODUCT CONDITION$/i.test(x)) + 1 || 1).filter((x) => !/^PRODUCT CONDITION$/i.test(x));
  return { words: [...kept.filter((x) => FIT.test(x)), ...faults, ...kept.filter((x) => !FIT.test(x)), ...start].map((x) => x.replace(/[.\s]+$/, '')).join('. '), size };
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
    const own = ownWords(p.body_html);
    const label = optionOf(p, p.variants?.[0] ?? {}, /size/i);
    // "See tech specs" stands where the label is gone. The shop's guess is as good as it gets then, and it is said that it is one.
    const size = /^see /i.test(label) && own.size ? usedSize(own.size) : undefined;
    // A sales sample was shown to buyers and not worn, which is neither new nor used.
    return {
      category, brand: maker(p), state: said.replace(/^./, (c) => c.toUpperCase()), ...(said && said !== 'sample' ? { condition } : {}),
      description: [/^estimated/i.test(label) || size ? 'The shop estimated the size' : '', own.words].filter(Boolean).join('. '), ...(size?.size ? { size } : {}),
    };
  },
});
