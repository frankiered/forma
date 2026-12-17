import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreLists } from '@/retailers/contract';
import { withoutQuery } from '@/retailers/shared';
import { NOT_FOR_MEN, NOT_LEGS, beforeMeasures, isLegs, sellersWords, usedSize, type UsedSize } from '@/retailers/used/shop';
import { linesOf, readTape, sizeRemarks, tapeChart } from '@/retailers/used/tape';
import { categoryFrom, compositionFrom, plain } from '@/server/import/facts';
import { FetchProblem } from '@/server/net/problem';

interface Named { display?: string }
interface Tile {
  id?: string; title?: string; brand?: string; description?: string; condition?: string; price_amount?: { val?: string; currency_code?: string }; colors?: { name?: string }[];
  inventory?: { status?: string; size_quantities?: { size_id?: string; quantity_available?: number; size_obj?: Named }[] };
  catalog?: { department_obj?: Named; category_obj?: Named; category_feature_objs?: Named[] }; cover_shot?: { url?: string; url_large?: string };
}

/** Category pages for men. Search is closed to automated readers, and these are open. Each holds 48 listings. */
const PAGES: Record<CategoryId, string[]> = {
  tshirt: ['Men-Shirts'], polo: ['Men-Shirts'], shirt: ['Men-Shirts'], knitwear: ['Men-Sweaters', 'Men-Shirts'], jacket: ['Men-Jackets_&_Coats'], trousers: ['Men-Pants'], jeans: ['Men-Jeans'], shorts: ['Men-Shorts'],
};
const KIND: Record<string, CategoryId> = { Sweaters: 'knitwear', 'Jackets & Coats': 'jacket', Pants: 'trousers', Jeans: 'jeans', Shorts: 'shorts' };
const SHIRTS: Record<string, CategoryId> = {
  'Tees - Short Sleeve': 'tshirt', 'Tees - Long Sleeve': 'tshirt', Polos: 'polo', 'Casual Button Down Shirts': 'shirt', 'Dress Shirts': 'shirt', 'Sweatshirts & Hoodies': 'knitwear',
};
/** The site's own codes. A listing without one says nothing about its state. */
const STATE: Record<string, string> = { nwt: 'New with tags', uln: 'Like new', ug: 'Good', uf: 'Fair', not_nwt: '' };
const SEVERAL = /\b(bundle|lot|set) of\b|\bbundle\b|\blot\b|\b\d+[ -]?(pack|pcs|pieces)\b/i;

/** Sellers choose the section, and some choose a wrong one. A title that clearly names another garment wins, and then nothing is sure. */
function garmentOf(t: Tile, title: string): CategoryId | null {
  const section = t.catalog?.category_obj?.display ?? '';
  const kind = section === 'Shirts' ? SHIRTS[t.catalog?.category_feature_objs?.[0]?.display ?? ''] : KIND[section];
  if (kind && isLegs(kind) && NOT_LEGS.test(title)) return null;
  // The brand's name is full of polos.
  const said = categoryFrom(title.toLowerCase().replace(/\bpolo (golf |sport )?ralph lauren\b|\bpolo (golf|sport)\b/g, ' ').replace(plain(t.brand, 80).toLowerCase(), ' '));
  // Nearly every top is called a shirt by somebody.
  return kind && (!said || said === kind || (said === 'shirt' && section === 'Shirts')) ? kind : null;
}

function sizeOf(label: string, title: string): UsedSize {
  const size = usedSize(label.replace(/^(waist|neck|chest)\s+/i, ''));
  const pair = /\b(\d{2})\s?[x×/]\s?(\d{2})\b/i.exec(title);
  return pair && !size.length && pair[1] === size.size ? { size: size.size, length: pair[2]! } : size;
}

interface Page { tiles: Tile[]; next: string }
/** The page carries its own data for its own script. Undefined for a page without it, such as a check for robots. */
function pageIn(html: string): Page | undefined {
  const mark = 'window.__INITIAL_STATE__=';
  const from = html.indexOf(mark);
  if (from < 0) return undefined;
  const script = html.slice(from + mark.length, html.indexOf('</script>', from));
  const end = script.lastIndexOf(';(function(');
  try {
    const state = JSON.parse(end < 0 ? script : script.slice(0, end)) as { $_category?: { gridData?: { data?: Tile[]; more?: { next_max_id?: string | number } } } };
    const grid = state.$_category?.gridData;
    return Array.isArray(grid?.data) ? { tiles: grid.data, next: String(grid.more?.next_max_id ?? '') } : undefined;
  } catch {
    return undefined;
  }
}

function piece(t: Tile, wanted: CategoryId, address: string | undefined): ListedPiece | null {
  const title = plain(t.title);
  const left = (t.inventory?.size_quantities ?? []).filter((q) => (q.quantity_available ?? 0) > 0);
  if (!address || !title || t.inventory?.status !== 'available' || !left.length || t.catalog?.department_obj?.display !== 'Men' || NOT_FOR_MEN.test(title) || SEVERAL.test(title) || garmentOf(t, title) !== wanted) return null;
  const description = plain(t.description, 2000);
  const composition = compositionFrom(description);
  const state = STATE[t.condition ?? ''];
  const price = Number(t.price_amount?.val);
  const picture = t.cover_shot?.url_large ?? t.cover_shot?.url ?? '';
  const colour = (t.colors ?? []).map((c) => plain(c.name, 30)).filter(Boolean).join(' / ');
  // Sellers name themselves and print measurements and search words below what they say about the piece.
  const about = beforeMeasures(description).split(/\bkeywords?\b|\btags?:|#/i, 1)[0]!.replace(/\S*@\S+/g, ' ').replace(/\s+/g, ' ').trim();
  const variants = left.map((q) => ({ colour, ...sizeOf(plain(q.size_obj?.display ?? q.size_id, 40), title), price: price > 0 ? price : null, availability: 'in_stock' as const }));
  // The whole description comes with the list, so the seller's own tape needs no second request.
  const words = linesOf(t.description, 3000);
  const chart = tapeChart(readTape(words, wanted, [...new Set(variants.map((v) => v.size))]).taped, sellersWords(wanted), wanted);
  const remarks = sizeRemarks(words.replace(/\S*@\S+/g, ' '));
  return {
    url: address, title, brand: plain(t.brand, 80), category: wanted, imageUrl: picture.startsWith('https://') ? picture : null, currency: plain(t.price_amount?.currency_code, 3),
    ...(state === undefined ? {} : { condition: t.condition === 'nwt' ? 'new' as const : 'used' as const }), ...(composition ? { composition } : {}),
    text: [state ? `Condition: ${state}` : '', t.catalog?.category_feature_objs?.[0]?.display ?? '', remarks && about.slice(0, 300).includes(remarks) ? '' : remarks, about.slice(0, 300)].filter(Boolean).join('. '),
    ...(chart ? { chart } : {}), variants,
  };
}

/** One page of shirts holds a handful of polos. Below this many a second page is worth a request, and there is never a third. */
const ENOUGH = 30;
const MOST_PAGES = 2;

export const poshmarkLists: StoreLists = {
  categories: Object.keys(PAGES) as CategoryId[],
  async read(net, category, missed) {
    const found = new Map<string, ListedPiece>();
    const open = PAGES[category].map((name) => `https://poshmark.com/category/${name}`);
    let problem: unknown;
    let answered = false;
    for (let asked = 0; asked < MOST_PAGES && open.length; asked++) {
      const address = open.shift()!;
      let html = '';
      try {
        html = (await net.get(address)).text;
      } catch (error) {
        problem ??= error;
        // A refusal counts for the whole site.
        if (error instanceof FetchProblem && ['blocked', 'rate_limited', 'robots'].includes(error.code)) break;
        continue;
      }
      const page = pageIn(html);
      if (!page) {
        missed?.('A part of the list could not be understood.');
        continue;
      }
      answered = true;
      const addresses = new Map([...html.matchAll(/href="(\/listing\/[^"?]+-([0-9a-f]{24}))"/g)].map((m) => [m[2]!, withoutQuery(new URL(m[1]!, 'https://poshmark.com'))]));
      for (const t of page.tiles) {
        const x = piece(t, category, addresses.get(t.id ?? ''));
        if (x && !found.has(t.id!)) found.set(t.id!, x);
      }
      if (page.next && found.size < ENOUGH) open.push(`${address.split('?')[0]}?max_id=${encodeURIComponent(page.next)}`);
    }
    if (!answered) throw problem ?? new FetchProblem('bad_type', 'The list could not be understood.');
    return [...found.values()];
  },
};
