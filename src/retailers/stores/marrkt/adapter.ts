import type { CategoryId } from '@/domain/categories';
import { isLegs, optionOf, sizeInName, tagsOf, usedShop } from '@/retailers/used/shop';
import { plain } from '@/server/import/facts';
import { FetchProblem, type Net } from '@/server/net/problem';

const KIND: Record<string, CategoryId> = {
  shirts: 'shirt', 'polo shirts': 'polo', 't-shirts': 'tshirt', knitwear: 'knitwear', sweatshirts: 'knitwear', 'jackets & coats': 'jacket', 'leather jackets': 'jacket', denim: 'jeans', trousers: 'trousers', shorts: 'shorts',
};
/** The tag is typed by hand, so only words that name a state count. */
const STATE = /^(new with(out)? tags|unworn|excellent|very good|good|fair|well worn)$/i;

/** The shop stands in Britain and shows visitors their own money. Its lists do not say which, and any of its pages does. */
async function currency(net: Net): Promise<string> {
  const { text } = await net.get('https://www.marrkt.com/');
  const active = /Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"([A-Z]{3})"/.exec(text)?.[1];
  if (!active) throw new FetchProblem('bad_type', 'The shop did not say which currency its prices are in.');
  return active;
}

/** Pre-owned designer menswear. The tags also hold the name of each seller, which is never passed on. */
export default usedShop({
  id: 'marrkt', label: 'Marrkt', at: 'www.marrkt.com', host: 'marrkt.com', currency, oneOff: true,
  collections: {
    tshirt: ['tops-t-shirts'], polo: ['tops-polo-shirts'], shirt: ['tops-shirts'], knitwear: ['tops-knitwear', 'tops-sweatshirts'], jacket: ['outerwear-jackets-coats', 'outerwear-leather-jackets'],
    trousers: ['bottoms-trousers'], jeans: ['bottoms-denim'], shorts: ['bottoms-shorts'],
  },
  about(p) {
    const tags = tagsOf(p);
    const tagged = (name: string) => tags.find((t) => t.toLowerCase().startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? '';
    const category = KIND[tagged('item').toLowerCase()];
    if (!category || tags.some((t) => /^womens?$/i.test(t))) return null;
    const state = STATE.exec(tagged('condition'))?.[0] ?? '';
    const size = isLegs(category) ? sizeInName(p.title ?? '') : undefined;
    const label = size ? optionOf(p, p.variants?.[0] ?? {}, /size/i) : '';
    return {
      category, brand: plain(p.vendor, 80), state, ...(state ? { condition: /^new with tags$/i.test(state) ? 'new' as const : 'used' as const } : {}),
      ...(size ? { size } : {}), ...(label ? { words: `Size on the label: ${label}` } : {}),
    };
  },
});
