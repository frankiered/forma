import * as cheerio from 'cheerio';
import type { ListedPiece, StoreAdapter, WindowLists } from '@/retailers/contract';
import { assemble, onHost, rowsOf, sizesOf, withoutQuery } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { answersOf, garmentOf } from '@/retailers/window';

interface Picture { type?: string; kind?: string; url?: string }
interface Tile {
  type?: string; kind?: string; name?: string; sectionName?: string; seo?: { keyword?: string; seoProductId?: string };
  detail?: { colors?: { name?: string; price?: number; availability?: string; pdpMedia?: Picture; xmedia?: Picture[] }[] };
  availableColors?: { colorName?: string }[];
}
const STOCK: Record<string, ListedPiece['variants'][number]['availability']> = { in_stock: 'in_stock', low_on_stock: 'in_stock', out_of_stock: 'out_of_stock', coming_soon: 'out_of_stock' };
/** The garment alone, which the shop calls plain, before a person wearing it. */
function pictureOf({ xmedia = [], pdpMedia }: { xmedia?: Picture[]; pdpMedia?: Picture }): string {
  const url = [xmedia.find((m) => m.type === 'image' && m.kind === 'plain'), pdpMedia, xmedia.find((m) => m.type === 'image')].find((m) => m?.url?.startsWith('https://static.zara.net/'))?.url;
  return url?.replace('{width}', '750') ?? '';
}
interface List { productGroups?: { elements?: { commercialComponents?: Tile[] }[] }[] }
/** The state that the page starts with. Some sections have their list in it, and then never load it. */
function written(html: string): List | null {
  const mark = 'window.zara.viewPayload = ';
  const from = html.indexOf(mark);
  if (from < 0) return null;
  try {
    const state = JSON.parse(html.slice(from + mark.length, html.indexOf('</script>', from)).trim().replace(/;$/, '')) as List;
    return state.productGroups?.length ? state : null;
  } catch {
    return null;
  }
}
const page = (name: string) => `https://www.zara.com/us/en/${name}.html`;
/** A section is a page of tiles, one for each color. Sizes are not in it. */
const windowLists: WindowLists = {
  // The page of a whole garment shows a selection, so the larger sections below it are read too.
  sections: {
    tshirt: [page('man-tshirts-l855'), page('man-tshirts-basics-l856'), page('man-t-shirts-short-sleeved-l19355'), page('man-tshirts-long-length-l863'), page('man-tshirts-printed-l867')],
    polo: [page('man-polos-l733'), page('man-polos-long-sleeve-l2550')],
    shirt: [page('man-shirts-l737'), page('man-shirts-basics-l741'), page('man-shirts-formal-l751'), page('man-overshirts-l3174')],
    knitwear: [page('man-knitwear-l681'), page('man-half-zip-tops-l16485'), page('man-sweatshirts-l821'), page('man-sweatshirts-hoodies-l1525')],
    jacket: [page('man-jackets-l640'), page('man-outerwear-coats-l719'), page('man-blazers-l608')],
    trousers: [page('man-trousers-l838')],
    jeans: [page('man-jeans-l659'), page('man-jeans-straight-l677'), page('man-jeans-slim-l675')], shorts: [page('man-bermudas-l592')],
  },
  holds: (url) => url.hostname === 'www.zara.com' && /^\/us\/en\/category\/\d+\/products$/.test(url.pathname),
  inPage: written,
  read(seen, category) {
    const pieces = new Map<string, ListedPiece>();
    const tiles = answersOf<List>(windowLists, seen).flatMap((a) => (a.productGroups ?? []).flatMap((g) => (g.elements ?? []).flatMap((e) => e.commercialComponents ?? [])));
    for (const t of tiles) {
      const title = titleCase(plain(t.name));
      const { keyword = '', seoProductId = '' } = t.seo ?? {};
      if (t.type !== 'Product' || t.kind !== 'Wear' || t.sectionName !== 'MAN' || !/^[\w-]+$/.test(keyword) || !/^\d+$/.test(seoProductId) || garmentOf(title, '', category) !== category) continue;
      const url = page(`${keyword}-p${seoProductId}`);
      const piece = pieces.get(url) ?? { url, title, brand: 'Zara', category, imageUrl: null, currency: 'USD', condition: 'new', pictures: [], variants: [] };
      pieces.set(url, piece);
      for (const c of t.detail?.colors ?? []) {
        const colour = titleCase(plain(c.name, 80));
        if (piece.variants.some((v) => v.colour === colour)) continue;
        piece.variants.push({ colour, size: '', price: typeof c.price === 'number' && c.price > 0 ? c.price / 100 : null, availability: STOCK[c.availability ?? ''] ?? 'unknown' });
        const imageUrl = pictureOf(c);
        if (imageUrl) piece.pictures!.push({ colour, imageUrl });
        piece.imageUrl ??= imageUrl || null;
      }
    }
    // A tile also names the piece's other colors. Those without a tile of their own are known by name only.
    for (const t of tiles) {
      const piece = pieces.get(page(`${t.seo?.keyword}-p${t.seo?.seoProductId}`));
      for (const c of piece ? t.availableColors ?? [] : []) {
        const colour = titleCase(plain(c.colorName, 80));
        if (colour && !piece!.variants.some((v) => v.colour === colour)) piece!.variants.push({ colour, size: '', price: null, availability: 'unknown' });
      }
    }
    return [...pieces.values()].filter((p) => p.variants.length);
  },
};

const zara: StoreAdapter = {
  id: 'zara', label: 'Zara', matches: onHost('zara.com'), canonical: withoutQuery, windowLists,
  browser: {
    ready: 'script[type="application/ld+json"]', openPanel: 'button[data-qa-action*="size-guide"]', panel: 'table[class*="measure-size-guide"]', centimetres: '#size-guide-unit-cm',
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    const title = linked?.name || plain($('h1').first().text());
    const charts = $('table[class*="measure-size-guide"]').toArray().map((table) => {
      const guide = $(table).closest('[class*="size-guide"]:has(h1), .zrc-size-guide').first();
      const unit = /^cm$/i.test($('#size-guide-unit-cm[aria-current="true"]').text().trim()) ? 'cm' : $('#size-guide-unit-in[aria-current="true"]').length ? 'in' : undefined;
      return parseChart(rowsOf($, table), { category: categoryFrom(title) ?? undefined, unit, context: guide.find('h1,p').toArray().map((e) => $(e).text()).join('. '), knownSizes: sizesOf(variants), reliability: 'retailer_product' });
    });
    const notes = charts.some((c) => c.measurements.length) ? [] : ['The size guide was not open on this page, so there are no garment measurements. Open the size guide on the page and read it again.'];
    return assemble({ retailer: 'zara', notes, url, title, brand: linked?.brand || 'Zara', composition: linked?.composition, imageUrl: linked?.image ?? null, variants, fetchedAt, fitText: linked?.description ?? '' }, linked?.description ?? '', charts);
  },
};

export default zara;
