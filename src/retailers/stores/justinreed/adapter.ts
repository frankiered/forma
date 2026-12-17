import type { CategoryId } from '@/domain/categories';
import { tagsOf, usedShop } from '@/retailers/used/shop';
import { plain } from '@/server/import/facts';

const KIND: Record<string, CategoryId> = {
  't-shirts': 'tshirt', shirts: 'shirt', sweaters: 'knitwear', hoodies: 'knitwear', sweatshirts: 'knitwear', 'sweatshirts & hoodies': 'knitwear', jackets: 'jacket', coats: 'jacket', 'jackets & coats': 'jacket', vests: 'jacket', blazers: 'jacket',
  pants: 'trousers', jeans: 'jeans', shorts: 'shorts',
};

/** Old clothes of these makers stand under "Vintage", and the name begins with who made them. With a band on it, nobody says who did. */
const MAKERS: Record<string, string> = { levi: "Levi's", carhartt: 'Carhartt', oakley: 'Oakley' };
const makerOf = (vendor: string, title: string): string => (/^vintage$/i.test(vendor) ? MAKERS[/^(?:vintage )?(levi|carhartt|oakley)(?:['’]?s)?\b/i.exec(title)?.[1]?.toLowerCase() ?? ''] : undefined) ?? vendor;

/** Archive and consigned designer clothes. The shop never says whether a piece was worn, so nothing is said about it here either. */
export default usedShop({
  id: 'justinreed', label: 'Justin Reed', at: 'justinreed.com', host: 'justinreed.com', currency: 'USD', oneOff: true,
  // Twice the waist is the number on the label in nearly every pair of trousers, so it is measured across.
  flat: 'Garment measurements by the shop, in inches, with the piece lying flat. The length runs from top to bottom, the sleeve along its outer seam.',
  collections: {
    tshirt: ['t-shirts'], polo: ['shirts'], shirt: ['shirts'], knitwear: ['sweaters', 'sweatshirts-hoodies'], jacket: ['jackets-coats', 'suits-blazers'], trousers: ['pants'], jeans: ['jeans'], shorts: ['shorts'],
  },
  about(p) {
    const tags = tagsOf(p);
    const kind = KIND[plain(p.product_type).toLowerCase()];
    if (!kind || !tags.includes('Men') || tags.some((t) => /^(women|female)$/i.test(t))) return null;
    // "6Y" is the size of a child.
    if (p.variants?.some((v) => /^\d{1,2}Y$/i.test(v.option1 ?? ''))) return null;
    const polo = (kind === 'shirt' || kind === 'tshirt') && /\bpolo\b/i.test(p.title ?? '');
    return { category: polo ? 'polo' : kind, brand: makerOf(plain(p.vendor, 80), plain(p.title)) };
  },
});
