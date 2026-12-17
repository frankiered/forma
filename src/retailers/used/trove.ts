import type { CategoryId } from '@/domain/categories';
import type { StoreAdapter } from '@/retailers/contract';
import type { ListedProduct } from '@/retailers/shopify';
import { NOT_FOR_MEN, tagsOf, usedShop, type UsedShop } from './shop';

/** Trove writes two colors in the tags: a plain one to filter by, and the brand's own name for it. */
const PLAIN = /^(black|blue|brown|gr[ae]y|green|khaki|multi|natural|navy|orange|pink|purple|red|tan|white|yellow|(light|medium|dark) (wash|blue)|medium grey)$/i;
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The brand's own name is the last part of the address. "Stratus" says little, so the plain color stands behind it unless the name has it. */
export function troveColour(p: ListedProduct): string {
  const tags = tagsOf(p);
  const end = p.handle?.split('_').at(-1) ?? '';
  const plainly = tags.find((t) => PLAIN.test(t)) ?? '';
  const own = tags.find((t) => !!end && slug(t) === end && !PLAIN.test(t) && !/^original$/i.test(t)) ?? '';
  return !own ? plainly : !plainly || own.toLowerCase().includes(plainly.toLowerCase()) ? own : `${own} (${plainly})`;
}

interface Options extends Pick<UsedShop, 'id' | 'label' | 'at' | 'host' | 'collections' | 'limit'> {
  brand: string;
  kind(product: ListedProduct): CategoryId | null;
  /** For things a brand sells there that nobody has worn. */
  unworn?: RegExp;
}
/** A brand's own second-hand shop, run by Trove. One product stands for a style in one color, with a size and a state for each piece that came back. */
export const troveShop = ({ brand, kind, unworn, ...shop }: Options): StoreAdapter => usedShop({
  ...shop, currency: 'USD', oneOff: false,
  about(p) {
    const tags = tagsOf(p);
    const title = p.title ?? '';
    // Old pieces carry both tags and are nearly all for women, so a piece has to say that it is for men alone.
    const forMen = (tags.some((t) => /^men('s)?$/i.test(t)) && !tags.some((t) => /^women('s)?$/i.test(t))) || (/\bmen['’]?s\b/i.test(title) && !NOT_FOR_MEN.test(title));
    const category = forMen ? kind(p) : null;
    const colour = troveColour(p);
    return category ? { category, brand, ...(colour ? { colour } : {}), ...(unworn?.test(title) ? {} : { condition: 'used' as const }) } : null;
  },
});
