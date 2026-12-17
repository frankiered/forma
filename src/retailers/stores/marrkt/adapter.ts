import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import { rowsOf } from '@/retailers/shared';
import { isLegs, optionOf, sizeInName, tagsOf, usedShop, usedSize, type UsedSize } from '@/retailers/used/shop';
import type { Taped } from '@/retailers/used/tape';
import { plain } from '@/server/import/facts';
import { FetchProblem, type Net } from '@/server/net/problem';

const KIND: Record<string, CategoryId> = {
  shirts: 'shirt', 'polo shirts': 'polo', 't-shirts': 'tshirt', knitwear: 'knitwear', sweatshirts: 'knitwear', 'jackets & coats': 'jacket', 'leather jackets': 'jacket', denim: 'jeans', trousers: 'trousers', shorts: 'shorts',
};
/** The tag is typed by hand, so only words that name a state count. */
const STATE = /^(new with(out)? tags|unworn|excellent|very good|good|fair|well worn)$/i;

/** The letter that the shop files a piece under. It gives one to every piece, whatever the label says. */
const LETTER = /^(x{0,4}s|m|x{0,4}l)$/i;
/** A label that means the same everywhere stays as it is. "3", "IV" and "15 1/2 - 33" mean something to one brand, and a bare 42 is a chest at one maker and a letter M at the next. */
function sizeOf(label: string, letter: string, legs: boolean): UsedSize | undefined {
  const own = usedSize(label);
  const clear = LETTER.test(own.size) || /^[2-5]XL$/.test(own.size) || /^(eu|uk|us|it|fr)\s?\d{2}/i.test(own.size) || (legs && /^(2[4-9]|3\d|4[0-2])$/.test(own.size));
  return clear || !LETTER.test(letter) ? undefined : { ...own, size: letter.toUpperCase() };
}

/** What the shop's page calls each measurement. Its sleeve runs from the armpit, which no other shop does, so it must not pass for an ordinary one. */
const NAMED: [RegExp, string, string][] = [[/^chest$/i, 'Pit to pit', ''], [/^sleeves?$/i, 'Sleeve inseam', ''], [/^hem$/i, 'Hem', 'Leg opening']];
/** The size guide on the page is the shop's own tape for this one piece, in a table of names and inches. */
function table(html: string, category: CategoryId, size: string): Taped[] {
  const from = html.indexOf('<table class="size-guide-table"');
  if (from < 0) return [];
  // The page is large and the rest of it has been read already.
  const $ = cheerio.load(html.slice(from, html.indexOf('</div>', from)));
  const how = plain($('p').text(), 600);
  return rowsOf($, 'table').flatMap(([label = '', value = '']) => {
    const hit = NAMED.find(([re]) => re.test(label));
    const name = /^sleeves?$/i.test(label) && !/sleeve\W+armpit/i.test(how) ? 'Sleeve' : isLegs(category) ? hit?.[2] || label : hit?.[1] ?? label;
    return Number.parseFloat(value) > 0 && /inch|cm/i.test(value) ? [{ size, name, value: value.replace(/\s*inch(es)?/i, ' in') }] : [];
  });
}

/** The shop stands in Britain and shows visitors their own money. Its lists do not say which, and any of its pages does. */
async function currency(net: Net): Promise<string> {
  const { text } = await net.get('https://www.marrkt.com/');
  const active = /Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"([A-Z]{3})"/.exec(text)?.[1];
  if (!active) throw new FetchProblem('bad_type', 'The shop did not say which currency its prices are in.');
  return active;
}

/** Pre-owned designer menswear. The tags also hold the name of each seller, which is never passed on. */
export default usedShop({
  id: 'marrkt', label: 'Marrkt', at: 'www.marrkt.com', host: 'marrkt.com', currency, oneOff: true, table,
  named: {
    about: 'Garment measurements by the shop. The waist is the garment circumference, all the way around the waistband. The inseam runs from crotch to hem.',
    from(p, category, size) {
      const inName = isLegs(category) ? sizeInName(p.title ?? '') : undefined;
      return inName ? [{ size, name: 'Waist', value: `${inName.size} in` }, ...(inName.length ? [{ size, name: 'Inseam', value: `${inName.length} in` }] : [])] : [];
    },
  },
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
    const option = optionOf(p, p.variants?.[0] ?? {}, /size/i);
    const size = (isLegs(category) ? sizeInName(p.title ?? '') : undefined) ?? sizeOf(option, tagged('clothing size'), isLegs(category));
    const label = size ? option : '';
    return {
      category, brand: plain(p.vendor, 80), state, ...(state ? { condition: /^new with tags$/i.test(state) ? 'new' as const : 'used' as const } : {}),
      ...(size ? { size } : {}), ...(label ? { words: `Size on the label: ${label}` } : {}),
    };
  },
});
