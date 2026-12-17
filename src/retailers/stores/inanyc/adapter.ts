import { tagsOf, usedShop, usedSize } from '@/retailers/used/shop';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';

/** The shop's own scale, which it prints below every piece. */
const RATING: Record<string, string> = { 1: 'New or like new', 2: 'Gently worn, excellent', 3: 'Light wear, good', 4: 'Minor flaws', 5: 'Worn and loved' };
/** The plain colors that the shop filters by. */
const COLOUR = /^(black|blue|brown|cream|green|gr[ae]y|multi|navy|orange|pink|purple|red|tan|white|yellow)$/i;
const CLOTHES = /^men's (jackets|shirts|pants|blazers)/i;

/** Consigned designer clothes. One collection holds everything for men, so each garment is found by its name. */
export default usedShop({
  id: 'inanyc', label: 'INA NYC', at: 'inanyc.com', host: 'inanyc.com', currency: 'USD', oneOff: true, limit: 250,
  collections: { tshirt: ['men'], polo: ['men'], shirt: ['men'], knitwear: ['men'], jacket: ['men'], trousers: ['men'], jeans: ['men'], shorts: ['men'] },
  about(p) {
    const brand = plain(p.vendor, 80);
    const title = plain(p.title);
    const tags = tagsOf(p);
    // Below the line of dashes stands what the shop says on every page, and a stock number ends what it says of this piece.
    const own = plain(plain(p.body_html, 4000).split(/-{6,}|ALL SALES ARE FINAL/, 1)[0], 1500).replace(/\s(INA-)?\d{2,6}-\d{1,4} \d{6,}\s*$/, '');
    const named = categoryFrom(title.toLowerCase().replace(brand.toLowerCase(), ' '));
    const category = named === 'shirt' && /\bt-shirt\b/i.test(own) ? 'tshirt' : named;
    if (!category || !tags.some((t) => CLOTHES.test(t)) || /\b(suit|tuxedo)\b/i.test(title)) return null;
    const said = (field: RegExp) => new RegExp(`\\b${field.source}:\\s*(.{1,40}?)\\s*(?=\\b(?:size|colou?r|fabric|material|condition rating|measurements?):|$)`, 'i').exec(own)?.[1] ?? '';
    const option = p.options?.some((o) => /size/i.test(o.name ?? '')) ? usedSize(p.variants?.[0]?.option1 ?? '') : { size: '' };
    return {
      category, brand, condition: 'used', state: RATING[said(/condition rating/)] ?? '', colour: titleCase(said(/colou?r/) || (tags.find((t) => COLOUR.test(t)) ?? '')),
      size: option.size ? option : usedSize(said(/size/).replace(/\s*\(.*$/, '')),
      description: own.replace(/This item can be found.{1,80}?(location|store|boutique)\b\.?/i, ' ').replace(/\bCondition Rating:(\s*\d)?/i, ' ').replace(/\s+/g, ' ').trim(),
    };
  },
});
