import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, visibleText } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { NOT_A_GARMENT, categoryFrom, plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { FetchProblem } from '@/server/net/problem';

/** The size guide holds the same table twice, inches then centimeters. Which is which is only in the page's own toggle binding. */
/** The page wraps the table rows in <template> tags, which the parser sets aside. Taking the tags out leaves the rows. */
function bodyChart(html: string): ChartResult[] {
  const $ = cheerio.load(html.replace(/<\/?template\b[^>]*>/gi, ''));
  const guide = $('.sizeGuide__content').toArray().map((box) => ({ unit: /sizeconversion\s*===\s*'cm-/.test($(box).attr(':class') ?? '') ? ('cm' as const) : /sizeconversion\s*===\s*'in-/.test($(box).attr(':class') ?? '') ? ('in' as const) : undefined, rows: rowsOf($, $(box).find('table').first()[0]!) }));
  const chosen = guide.find((g) => g.unit === 'cm') ?? guide.find((g) => g.unit === 'in');
  if (!chosen) return [];
  const sizes = chosen.rows.map((r) => r[0] ?? '').filter((s) => /^\d+$/.test(s));
  // A general conversion table for the whole range, so it is never this garment's own measurement.
  return [parseChart(chosen.rows, { unit: chosen.unit, kind: 'body', knownSizes: sizes, reliability: 'retailer_generic' })];
}

/** The category pages are empty until they read their products from this public address, forty at a time. */
const listAt = (section: string, page: number) => `https://www.zegna.com/content/zegna-commerce/zegna-countries/zegna-us/en/ready-to-wear/${section}/jcr:content/listing-grid.elementList.json?sort=featured&pageNumber=${page}`;
/** The shop's own sections and how many pages of each are read. There are no shorts while they are out of season. Five-pocket pants stand among the jeans. */
const SECTIONS: Partial<Record<CategoryId, [section: string, pages: number][]>> = {
  tshirt: [['t-shirts', 1]], polo: [['polo-shirts', 2]], shirt: [['shirts', 2], ['chore-jackets-overshirts', 1]], knitwear: [['sweaters', 3]],
  jacket: [['coats-and-jackets', 2], ['blazers', 1]], trousers: [['pants', 2], ['jeans', 1]], jeans: [['jeans', 2]],
};
interface Sku { size?: string; stockOnline?: string }
interface Element { productCode?: string; name?: string; brand?: string; pdpUrl?: string; images?: { default?: string; front?: string }; purchasePrice?: string; discountPrice?: string; outOfStock?: boolean; productSkus?: Sku[] }

/** Names begin with the color: "Dark Olive Green and Brown Cashmere Jacket". Words from outside these two lists end it. */
const SHADE = new Set(['dark', 'light', 'pastel', 'brick', 'cream', 'optical', 'ink', 'reddish']);
const HUE = new Set(['black', 'white', 'grey', 'navy', 'blue', 'indigo', 'green', 'olive', 'foliage', 'brown', 'beige', 'taupe', 'red', 'rust', 'burgundy', 'pink', 'orange', 'yellow', 'ochre', 'purple', 'lilac', 'teal']);
function colourOf(name: string): string {
  const words = name.split(' ');
  const known = (w?: string) => !!w && (SHADE.has(w.toLowerCase()) || HUE.has(w.toLowerCase()));
  let end = 0;
  while (known(words[end]) || (end > 0 && words[end] === 'and' && known(words[end + 1]))) end++;
  while (end > 0 && !HUE.has(words[end - 1]!.toLowerCase())) end--;
  return words.slice(0, end).join(' ');
}

function listed(elements: Element[], wanted: CategoryId): ListedPiece[] {
  return elements.flatMap((e): ListedPiece[] => {
    const name = plain(e?.name);
    // A tile of the list may be a picture or a story instead of a product.
    if (!e?.productCode || !name || !/^\/us-en\/[\w./%-]+$/.test(e.pdpUrl ?? '')) return [];
    const kind = /\bblouson\b/i.test(name) ? 'jacket' : categoryFrom(name);
    if (kind ? kind !== wanted : NOT_A_GARMENT.test(name)) return [];
    const price = /^\$([\d,]+(?:\.\d{1,2})?)$/.exec(plain(e.discountPrice || e.purchasePrice, 20))?.[1]?.replace(/,/g, '');
    const image = e.images?.default ?? e.images?.front;
    const entry = { colour: colourOf(name), price: price ? Number(price) : null };
    const sizes = (Array.isArray(e.productSkus) ? e.productSkus : []).slice(0, 40).flatMap((s) => {
      const size = plain(s.size, 20);
      const stock = /^\d+$/.test(s.stockOnline ?? '') ? Number(s.stockOnline) : null;
      return size ? [{ ...entry, size, availability: e.outOfStock || stock === 0 ? ('out_of_stock' as const) : stock ? ('in_stock' as const) : ('unknown' as const) }] : [];
    });
    return [{
      url: zegna.canonical(new URL(e.pdpUrl!, 'https://www.zegna.com')), title: name, brand: plain(e.brand, 80) || 'Zegna', category: wanted, currency: 'USD', imageUrl: image?.startsWith('https://') ? image : null,
      variants: sizes.length ? sizes : [{ ...entry, size: '', availability: e.outOfStock ? 'out_of_stock' : 'unknown' }],
    }];
  });
}

const zegna: StoreAdapter = {
  id: 'zegna', label: 'Zegna', matches: onHost('zegna.com'),
  canonical: (url) => `https://${url.host}${url.pathname}`,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url, text: page.text, kind: 'page' }];
  },
  lists: {
    categories: Object.keys(SECTIONS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      sections: for (const [section, pages] of SECTIONS[category] ?? []) {
        for (let page = 0; page < pages; page++) {
          try {
            const { text } = await net.get(listAt(section, page));
            answered = true;
            let data: { listElements?: Element[]; totalProducts?: number; numberProductsForPagination?: number } = {};
            try {
              data = JSON.parse(text) as typeof data;
            } catch { /* a page in place of the data lists nothing */ }
            // One product stands in several sections, each time under another address. Its code is the same.
            for (const e of Array.isArray(data?.listElements) ? data.listElements : []) for (const p of listed([e], category)) if (!found.has(e.productCode!)) found.set(e.productCode!, p);
            if ((page + 1) * (data?.numberProductsForPagination ?? 40) >= (data?.totalProducts ?? 0)) break;
          } catch (error) {
            problem ??= error;
            // A section that is gone for the season does not cost the others. After any other answer the shop is asked nothing more.
            if (!(error instanceof FetchProblem) || error.code !== 'not_found') break sections;
            break;
          }
        }
      }
      if (problem && !answered) throw problem;
      return [...found.values()].slice(0, 150);
    },
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const meta = (name: string) => plain($(`meta[name="${name}"]`).first().attr('content'), 200);
    const title = linked?.name || plain($('h1').first().text());
    // The shop draws its size list with a script, so the page as fetched has colour, price and image but no per-size stock.
    const variants = linked?.variants.length ? linked.variants : [];
    const notes = ['The shop fills in its size list and stock with a script, so sizes and stock are not on the page as read. Pick the size at the shop.'];
    if (variants.length && variants.every((v) => v.price === null)) notes.push('The page shows no price.');
    const text = [linked?.description, visibleText($).slice(0, 4000)].filter(Boolean).join('\n');
    return assemble({
      retailer: 'zegna', url, title, brand: linked?.brand || meta('brand') || 'Zegna', reference: meta('productCode'), composition: linked?.composition, imageUrl: linked?.image ?? null, variants, notes, fetchedAt, fitText: linked?.description ?? '',
    }, text, bodyChart(sources[0]?.text ?? ''));
  },
};

export default zegna;
