import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { NOT_A_GARMENT, categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

const home = 'https://www.jcrew.com';

interface Sku { colorCode?: string; colorName?: string; sizeCode?: string; size?: string; orderable?: boolean; price?: { amount?: number } }
interface Item { url?: string; productName?: string; fit?: string; productDescriptionRomance?: string; productDescriptionTech?: string[]; productDescriptionFit?: string[]; skus?: Record<string, Sku> }
type Children = Record<string, { details?: Item }>;
/** A page for several fits or several washes of one piece keeps each apart, with its own address. */
interface Fits extends Item { child?: Children | null; variationsData?: Record<string, { child?: Children }> | null }
interface State { props?: { initialState?: { products?: { productsByProductCode?: Record<string, Fits> } } } }

interface Money { amount?: number }
interface Tile {
  productCode?: string; productDescription?: string; primaryCategoryId?: string; extendedSize?: string; url?: string; tiles?: string[];
  colors?: { colorCode?: string; colorName?: string; skuShotTypes?: string[] }[];
  searchPrice?: number; listPrice?: Money | null; now?: Money | null; familyPrice?: { now?: Money | null } | null;
  badge?: { debugData?: { lowInventoryStatus?: { colorStats?: Record<string, { orderable?: number }> } } } | null;
}
interface ListState { props?: { initialState?: { array?: { data?: { productArray?: { selectedRefinements?: { cDisplayOn?: string }; productList?: { products?: Tile[] }[] } } } } } }

/** The men's listings. The shop serves some of them without their products, the sweaters always and the tees now and then, so most garments have a second source. */
const LISTS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['categories/clothing/tshirts-and-polos', 'features/new-arrivals'],
  polo: ['categories/clothing/tshirts-and-polos', 'features/the-cashmere-shop'],
  shirt: ['categories/clothing/shirts', 'categories/clothing/dress-shirts'],
  knitwear: ['categories/clothing/sweatshirts-and-sweatpants', 'features/the-cashmere-shop'],
  jacket: ['categories/clothing/coats-and-jackets', 'categories/clothing/blazers'],
  trousers: ['categories/clothing/pants-and-chinos', 'categories/clothing/suits-and-tuxedos'],
  jeans: ['categories/clothing/jeans'],
  shorts: ['categories/clothing/shorts'],
};
/** The shop's own shelves, for a name that does not say what the piece is. */
const SHELVES: Record<string, CategoryId> = {
  't-shirts': 'tshirt', henley: 'tshirt', polos: 'polo', shirts: 'shirt', 'dress-shirts': 'shirt', sweaters: 'knitwear',
  'coats-and-jackets': 'jacket', blazers: 'jacket', 'pants-and-chinos': 'trousers', jeans: 'jeans', shorts: 'shorts',
};
/** `Classic` is what the shop calls its ordinary size range beside Tall, and it stands on slim jeans too, so it says nothing about the cut. */
const cutOf = (fit = ''): string => (/^classic$/i.test(fit.trim()) ? '' : fit.trim().replace(/^(\d+) inch$/i, '$1-inch inseam').replace(/^(?=.)(?!.*inseam)(.*)$/, '$1 fit'));
/** Trousers give a few of their own numbers for one size: `Front rise: 11"; 15" leg opening (based on size 32/32).` They stay with that size. Widths are written all the way around. */
function fitChart(words: string[], category: CategoryId | undefined, sizes: string[]): ChartResult[] {
  const line = words.map((w) => plain(w, 300)).find((w) => /based on (a )?size \d/i.test(w)) ?? '';
  const size = /based on (?:a )?size (\d{2}(?:\/\d{2})?)/i.exec(line)?.[1];
  if (!size || !category) return [];
  const inches = String.raw`(\d+(?:\.\d+)?(?: \d\/\d)?) ?["”″]`;
  const rows = [['front rise', new RegExp(`front rise:? ${inches}`, 'i')], ['leg opening', new RegExp(`${inches} leg opening`, 'i')]] as const;
  const found = rows.flatMap(([name, at]) => { const n = at.exec(line)?.[1]; return n ? [[name, `${n} in`] as const] : []; });
  return found.length ? [parseChart([['Size', ...found.map(([name]) => name)], [size, ...found.map(([, n]) => n)]], { category, context: `Garment measurements, widths as the garment circumference. ${line}`, knownSizes: sizes, reliability: 'retailer_product' })] : [];
}
const MOST_LISTED = 150;
const MOST_PICTURES = 20;

function pieces(html: string, category: CategoryId): ListedPiece[] {
  let state: ListState;
  try {
    state = JSON.parse(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '{}') as ListState;
  } catch { return []; }
  const listing = state.props?.initialState?.array?.data?.productArray;
  // The prices come without a currency of their own. The listing says which prices it shows.
  if (listing?.selectedRefinements?.cDisplayOn !== 'standard_usd') return [];
  const found = new Map<string, ListedPiece>();
  for (const t of (listing.productList ?? []).flatMap((l) => l.products ?? [])) {
    const title = plain(t.productDescription);
    const path = /^\/[mp]\/mens\/[\w/-]+/.exec(t.url ?? '')?.[0];
    const shelf = NOT_A_GARMENT.test(title) ? undefined : (t.primaryCategoryId ?? '').split('|').reverse().map((x) => SHELVES[x]).find(Boolean);
    if (!title || !path || !t.productCode || (categoryFrom(title) ?? shelf) !== category) continue;
    const url = `${home}${path}`;
    // Several tiles, one for each color on show, belong to one piece.
    const piece = found.get(url) ?? { url, title, brand: 'J.Crew', category, currency: 'USD', imageUrl: null, text: cutOf(plain(t.extendedSize, 40)), variants: [], pictures: [] };
    found.set(url, piece);
    // A price for "select colors" does not say which, so then no price is claimed.
    const price = t.searchPrice && [t.listPrice, t.now, t.familyPrice?.now].some((p) => p?.amount === t.searchPrice) ? t.searchPrice : null;
    const stats = new Map(Object.entries(t.badge?.debugData?.lowInventoryStatus?.colorStats ?? {}).map(([code, s]) => [code.toUpperCase(), s.orderable] as const));
    for (const c of t.colors ?? []) {
      const code = c.colorCode ?? '';
      const colour = titleCase(plain(c.colorName, 80));
      // The shop also names colors that it no longer shows. Those are left out.
      if (!colour || (!t.tiles?.includes(code) && !stats.has(code.toUpperCase())) || piece.variants.some((v) => v.colour === colour)) continue;
      const left = stats.get(code.toUpperCase());
      piece.variants.push({ colour, size: '', price, availability: left === undefined ? 'unknown' : left > 0 ? 'in_stock' : 'out_of_stock' });
      const shot = c.skuShotTypes?.includes('_m') ? '_m' : c.skuShotTypes?.[0] ?? '';
      if (/^\w+$/.test(code) && /^_\w+$/.test(shot)) piece.pictures!.push({ colour, imageUrl: `${home}/s7-img-facade/${t.productCode}_${code}${shot}?wid=420&hei=420` });
    }
  }
  return [...found.values()].filter((p) => p.variants.length).map(({ pictures = [], ...p }) => (
    { ...p, imageUrl: pictures[0]?.imageUrl ?? null, ...(pictures.length > 1 ? { pictures: pictures.slice(0, MOST_PICTURES) } : {}) }
  ));
}

/** Sizes come from the page's embedded product data. The shop's size chart module is closed to automated reading by its robots file. */
const jcrew: StoreAdapter = {
  id: 'jcrew', label: 'J.Crew', matches: onHost('jcrew.com'),
  canonical: (url) => `https://${url.host}${url.pathname.replace(/\/$/, '')}`,
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    let item: Item = {};
    try {
      const state = JSON.parse($('script#__NEXT_DATA__').text() || '{}') as State;
      const { pathname } = new URL(url);
      const held = state.props?.initialState?.products?.productsByProductCode?.[pathname.split('/').filter(Boolean).at(-1) ?? ''];
      const fits = [held, ...Object.values(held?.variationsData ?? {})].flatMap((v) => Object.values(v?.child ?? {}).map((c) => c.details));
      item = fits.find((d) => d?.url === pathname) ?? held ?? {};
    } catch { /* not product data, so nothing is claimed */ }
    const variants: ParsedVariant[] = Object.values(item.skus ?? {}).slice(0, 400).map((s) => {
      const tall = /-T$/.test(plain(s.sizeCode, 12));
      return {
        colour: titleCase(plain(s.colorName, 80)), size: plain(s.sizeCode, 12).replace(/-T$/, ''), price: typeof s.price?.amount === 'number' ? s.price.amount : null, currency: 'USD',
        availability: s.orderable === true ? 'in_stock' : s.orderable === false ? 'out_of_stock' : 'unknown', note: '', url,
        ...(s.colorCode ? { colourCode: plain(s.colorCode, 20) } : {}), ...(tall ? { length: 'Tall' } : {}),
      };
    });
    const title = plain(item.productName);
    const category = categoryFrom(title) ?? undefined;
    const text = plain(`${(item.productDescriptionTech ?? []).join(' ')} ${cheerio.load(item.productDescriptionRomance ?? '').text()}`, 3000);
    const charts = fitChart(item.productDescriptionFit ?? [], category, [...new Set(variants.map((v) => v.size).filter(Boolean))]);
    const notes = title && !charts.length ? ['The shop keeps its size chart in a module that automated reading is not permitted to open, so no size chart was read. Paste one here to use it.'] : [];
    return assemble({
      retailer: 'jcrew', url, title, brand: 'J.Crew', country: 'US', currency: 'USD', variants, fetchedAt, notes, category,
      fitText: plain([cutOf(plain(item.fit, 40)).replace(/(?<=.)$/, '.'), ...(item.productDescriptionFit ?? [])].join(' '), 400),
    }, text, charts);
  },
  lists: {
    categories: Object.keys(LISTS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      for (const at of LISTS[category] ?? []) {
        try {
          const page = await net.get(`${home}/plp/mens/${at}?Npge=1&Nrpp=120`);
          answered = true;
          for (const p of pieces(page.text, category)) if (!found.has(p.url) && found.size < MOST_LISTED) found.set(p.url, p);
        } catch (error) {
          problem ??= error;
          // A list that was renamed leaves the others. After any other problem, above all a refusal, nothing more is asked.
          if (!(error instanceof FetchProblem) || error.code !== 'not_found') break;
        }
      }
      if (problem && !answered) throw problem;
      return [...found.values()];
    },
  },
};
export default jcrew;
