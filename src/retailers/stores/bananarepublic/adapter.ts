import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble } from '@/retailers/shared';
import { categoryFrom, plain } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

const host = 'bananarepublic.gap.com';
const home = `https://${host}`;
const productUrl = (pid: string) => `${home}/browse/product.do?pid=${pid}`;

interface Sku { description?: string; size_dimension1?: string; size_dimension2?: string | null; inventory_status?: { status?: string }; isInstock?: boolean; isOutOfStock?: boolean; price?: { effective_price?: number; currency?: string } }
interface Choice { style_id?: string; description?: string; skus?: Sku[] }
interface Linked { '@type'?: string; name?: string; description?: string; brand?: { name?: string }; offers?: { image?: string }[] }

/** The framework streams the page's data as string chunks. Join them. A listing is over a megabyte, so this works on the raw text. */
function streamed(html: string): string {
  return [...html.matchAll(/<script[^>]*>\s*self\.__next_f\.push\(([\s\S]*?)\)\s*;?\s*<\/script>/g)].map(([, sent]) => {
    try {
      const chunk = JSON.parse(sent!) as unknown[];
      return chunk[0] === 1 && typeof chunk[1] === 'string' ? chunk[1] : '';
    } catch { return ''; }
  }).join('');
}

/** The JSON object or list that starts here, up to its own closing bracket. */
function jsonAt(text: string, start: number): unknown {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i]!;
    if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) {
      try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

function objectsAfter(text: string, key: string): Record<string, Choice>[] {
  const found: Record<string, Choice>[] = [];
  for (let at = text.indexOf(key); at >= 0; at = text.indexOf(key, at + key.length)) {
    const value = jsonAt(text, at + key.length);
    if (typeof value === 'object' && value !== null) found.push(value as Record<string, Choice>);
  }
  return found;
}

interface Shown { ccId?: string; ccShortDescription?: string; ccName?: string; effectivePrice?: string; inventoryStatus?: string; images?: { type?: string; path?: string }[] }
interface Style { styleName?: string; webProductType?: string; styleColors?: Shown[] }

/** The men's listings. Each page holds the first 30 colors with every other color of those styles, and its later pages are loaded by a script from another host, so the narrower lists bring some of the rest. */
const LISTS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['t-shirts?cid=80117', 't-shirts/long-sleeve-t-shirts?cid=80117&style=5439', 't-shirts/crew-neck-t-shirts?cid=80117&style=3018745'],
  polo: ['polos?cid=10894', 'polos/sweater-polos?cid=10894&style=1083751', 'polos/luxury-touch-and-cotton-polos?cid=10894&style=1148752'],
  shirt: ['casual-shirts?cid=44873', 'dress-shirts?cid=44866', 'casual-shirts/oxford-shirts?cid=44873&style=1184121'],
  knitwear: ['sweaters?cid=28660', 'sweaters/crewneck-and-v-neck-sweaters?cid=28660&style=3053562', 'sweaters/half-zip-mockneck-and-turtleneck-sweaters?cid=28660&style=3050641'],
  jacket: ['coats-and-jackets?cid=1016720', 'blazers?cid=32643', 'coats-and-jackets/transitional-coats-and-jackets?cid=1016720&style=1194398'],
  trousers: ['chinos-and-casual-pants?cid=35878', 'dress-pants?cid=1072457', 'chinos-and-casual-pants/relaxed-fit-pants?cid=35878&style=3036615'],
  jeans: ['jeans?cid=5389', 'jeans/straight-fit-jeans?cid=5389&style=3017642', 'jeans/loose-fit-jeans?cid=5389&style=3050309'],
  shorts: ['shorts?cid=1020051', 'shorts/cotton-shorts?cid=1020051&style=1151872', 'shorts/pull-on-shorts?cid=1020051&style=3044013'],
};
const MOST_LISTED = 150;
const MOST_PICTURES = 20;

const nameOf = (c: Shown) => plain(c.ccShortDescription, 80) || plain(c.ccName, 80);
const pictureOf = (c: Shown) => {
  const path = c.images?.find((i) => i.type === 'P01_PRST')?.path?.replace(/^\/?webcontent\//, '') ?? '';
  return /^[\w/]+\.\w{3,4}$/.test(path) ? `https://content.gapinc.com/b/${path}?width=491` : null;
};

function pieces(html: string, category: CategoryId): ListedPiece[] {
  const text = streamed(html);
  const at = text.indexOf('"products":[{"styleId"');
  const styles = at < 0 ? null : jsonAt(text, text.indexOf('[', at));
  // The prices come without a currency. The page says which market it is made for, and the same prices stand on the product pages in dollars.
  if (!Array.isArray(styles) || !/"market":"us"/.test(text)) return [];
  return (styles as Style[]).flatMap((s): ListedPiece[] => {
    const title = plain(s.styleName);
    const type = plain(s.webProductType, 80);
    if (!title || (categoryFrom(title) ?? categoryFrom(type)) !== category) return [];
    // A listing joins styles that were numbered apart. Each has a page of its own, which shows only its own colors.
    const own = new Map<string, (Shown & { ccId: string })[]>();
    for (const c of s.styleColors ?? []) if (c.ccId && /^\d{9,10}$/.test(c.ccId)) own.set(c.ccId.slice(0, -3), [...(own.get(c.ccId.slice(0, -3)) ?? []), { ...c, ccId: c.ccId }]);
    return [...own.values()].map((colours) => {
      const pictures = new Map(colours.flatMap((c) => { const imageUrl = pictureOf(c); return imageUrl && nameOf(c) ? [[nameOf(c), imageUrl] as const] : []; }));
      return {
        // The order of the colors changes from visit to visit, so the lowest number stands for the style.
        url: productUrl(colours.map((c) => c.ccId).sort()[0]!), title, brand: 'Banana Republic', category, currency: 'USD', text: type,
        imageUrl: pictureOf(colours[0]!), ...(pictures.size > 1 ? { pictures: [...pictures].slice(0, MOST_PICTURES).map(([colour, imageUrl]) => ({ colour, imageUrl })) } : {}),
        variants: colours.map((c) => ({
          colour: nameOf(c), size: '', price: Number(c.effectivePrice) > 0 ? Number(c.effectivePrice) : null,
          availability: /^(in stock|low|very low)$/i.test(c.inventoryStatus ?? '') ? 'in_stock' : /^out of stock$/i.test(c.inventoryStatus ?? '') ? 'out_of_stock' : 'unknown',
        })),
      };
    });
  });
}

const stock = (s: Sku): ParsedVariant['availability'] =>
  s.inventory_status?.status === 'IN_STOCK' || s.isInstock === true ? 'in_stock' : s.inventory_status?.status === 'OUT_OF_STOCK' || s.isOutOfStock === true ? 'out_of_stock' : 'unknown';

const banana: StoreAdapter = {
  id: 'bananarepublic', label: 'Banana Republic',
  // Other gap.com subdomains are other shops with their own stock.
  matches: (url) => url.hostname === host,
  canonical(url) {
    const pid = url.searchParams.get('pid');
    return pid ? productUrl(pid) : `${home}${url.pathname}`;
  },
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const html = sources.find((s) => s.kind === 'page')?.text ?? '';
    const $ = cheerio.load(html);
    let linked: Linked = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const data = JSON.parse($(el).text()) as Linked;
        if (data['@type'] === 'Product') linked = data;
      } catch { /* not valid JSON, so not evidence */ }
    });
    const text = streamed(html);
    const pid = new URL(url).searchParams.get('pid') ?? '';
    const style = pid.slice(0, -3);
    const sets = objectsAfter(text, '"customer_choices":');
    const merged = Object.assign({}, ...sets.map((set) => Object.fromEntries(Object.entries(set).filter(([, c]) => c.style_id === style))));
    const names = new Map(sets.flatMap((s) => Object.entries(s)).filter(([, c]) => c.style_id === style && c.description && !c.skus).map(([id, c]) => [id, plain(c.description, 80)]));
    const choices = Object.entries(merged as Record<string, Choice>).filter(([, c]) => c.skus);
    const variants: ParsedVariant[] = choices.flatMap(([id, c]) => (c.skus ?? []).map((s): ParsedVariant => ({
      colour: names.get(id) ?? '', size: plain(s.size_dimension1 ?? s.description, 20), price: typeof s.price?.effective_price === 'number' ? s.price.effective_price : null, currency: plain(s.price?.currency, 3) || 'USD',
      availability: stock(s), note: '', url: productUrl(id), ...(s.size_dimension2 ? { length: plain(s.size_dimension2, 20) } : {}),
    }))).slice(0, 400);
    const title = plain(linked.name);
    const description = cheerio.load(linked.description ?? '').text();
    // Each style's own details sit between its style id and its closing universal id.
    const lo = text.indexOf(`"style_id":"${style}"`);
    const hi = text.indexOf(`"universal_style_id":"000${style}"`);
    const own = style && lo >= 0 && hi > lo ? text.slice(lo, hi) : '';
    const bullets = /"name":"Fabric","label":"Fabric & care","description":(?:null|"[^"]*"),"bullets":\[([^\]]*)\]/.exec(own)?.[1]?.replace(/"/g, '') ?? '';
    const image = plain(linked.offers?.[0]?.image, 500);
    const notes = title ? ['The shop draws its size chart with a script, so no size chart was read. Paste one here to use it.'] : [];
    return assemble({
      retailer: 'bananarepublic', url: pid ? productUrl(pid) : url, title, brand: 'Banana Republic', country: 'US', currency: 'USD', variants, fetchedAt, notes,
      category: categoryFrom(title) ?? undefined, images: image.startsWith('https://') ? [image] : [], imageUrl: image.startsWith('https://') ? image : null, fitText: plain(/Standard Fit:[^.]*\./i.exec(description)?.[0], 200),
    }, `${bullets}. ${description}`, []);
  },
  lists: {
    categories: Object.keys(LISTS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      for (const at of LISTS[category] ?? []) {
        try {
          const page = await net.get(`${home}/browse/men/${at}`);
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
export default banana;
