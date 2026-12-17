import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, sizesOf } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { FetchProblem } from '@/server/net/problem';

/** The address ends in the style number: M for the men's line, I for the suits, COH for the jeans that the shop takes from Citizens of Humanity. */
const isProductPath = (path: string) => /^\/product\/[^/]+-(?:M|I|COH)[\w%]*\d[\w%]*\.html$/i.test(path);
const brandOf = (title: string) => /^Citizens of Humanity\b/i.exec(title)?.[0] ?? 'Vince';

/** The men's listings. Each shows up to 30 pieces, and robots.txt closes the pages after the first. */
const LISTS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['men-t-shirts-polos', 'men-tees-hoodies-sale'],
  polo: ['men-t-shirts-polos', 'men-tees-hoodies-sale', 'men-sweaters'],
  shirt: ['men-shirts', 'men-shirts-sale'],
  knitwear: ['men-sweaters', 'men-sweatshirts-hoodies', 'men-cashmere'],
  jacket: ['men-jackets-outerwear', 'men-shirt-jackets', 'men-suiting'],
  trousers: ['men-pants', 'men-suiting', 'men-pants-shorts-sale'],
  jeans: ['men-denim-sale'],
  shorts: ['men-shorts', 'men-pants-shorts-sale'],
};
const MOST_LISTED = 150;

/** One tile for each color, and each color has its own address. */
function pieces(html: string, category: CategoryId): ListedPiece[] {
  return html.split('<div class="product" data-pid=').slice(1).flatMap((tile): ListedPiece[] => {
    const title = plain(/data-name="([^"]*)"/.exec(tile)?.[1]);
    const path = /href="(\/product\/[^"?#]+)/.exec(tile)?.[1] ?? '';
    // Most of these lists hold several garments and some shoes, so only a name that says what it is counts.
    if (!isProductPath(path) || (categoryFrom(title) ?? (/\bworkshirts?\b/i.test(title) ? 'shirt' : null)) !== category) return [];
    const currency = /data-cc="([A-Z]{3})"/.exec(tile)?.[1] ?? '';
    const price = Number(/class="sales">[\s\S]*?content="([\d.]+)"/.exec(tile)?.[1]);
    const picture = /<img[^>]*?src="(https:\/\/cdn\.media\.amplience\.net\/i\/vince\/[^"/]+_([^"/_]+)_\d+\/[^"]*)"/.exec(tile);
    // The tile names every color of the style. Its own is the one in the picture.
    const colour = [...tile.matchAll(/<button class="color-swatch[^>]*?title="([^"]*)"[^>]*?aria-describedby="([^"]*)"/g)].find((m) => m[2] === picture?.[2])?.[1];
    return [{
      url: `https://www.vince.com${path}`, title, brand: brandOf(title), category, currency, imageUrl: picture ? picture[1]!.replace(/&amp;/g, '&') : null,
      variants: [{ colour: titleCase(plain(colour, 80)), size: '', price: currency && price > 0 ? price : null, availability: 'unknown' }],
    }];
  });
}

/** The guide covers the whole brand and gives body ranges. Only its first inch table is read: the later ones are for suits and trousers. */
const guide = ($: cheerio.CheerioAPI, knownSizes: string[]) => {
  const table = $('#tab-size-in table').first();
  if (!table.length) return [];
  return [parseChart(rowsOf($, table), { unit: 'in', kind: 'body', knownSizes, reliability: 'retailer_generic', context: "Men's size guide, body measurements in inches" })];
};

/** Reads the schema.org data and the size guide that sit in the product page itself. */
const vince: StoreAdapter = {
  id: 'vince', label: 'Vince', matches: onHost('vince.com'),
  canonical: (url) => `https://${url.host}${url.pathname}`,
  async read(net, url, { fresh }) {
    if (!isProductPath(new URL(url).pathname)) throw new FetchProblem('not_found', 'That link is not a product page. Open the product itself.');
    const page = await net.get(url, { fresh });
    return [{ url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    return assemble({
      retailer: 'vince', url, title: linked?.name ?? '', brand: brandOf(linked?.name ?? ''), country: 'US', currency: 'USD', composition: linked?.composition || undefined,
      variants, fetchedAt, imageUrl: linked?.image ?? null, fitText: plain(linked?.description, 400),
    }, linked?.description ?? '', guide($, sizesOf(variants)));
  },
  lists: {
    categories: Object.keys(LISTS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      for (const at of LISTS[category] ?? []) {
        try {
          const page = await net.get(`https://www.vince.com/${at}/`);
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
export default vince;

