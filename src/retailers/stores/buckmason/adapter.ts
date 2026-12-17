import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, PageSource, StoreAdapter, StoreLists } from '@/retailers/contract';
import { assemble, onHost, rowsOf, sizesOf } from '@/retailers/shared';
import { sleevesFromShoulder } from '@/retailers/sleeves';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

interface Line { mid?: unknown; name?: string; fe_category_name?: string; gender?: string; colors?: Record<string, { name?: string; handle?: string; group?: string }[]>; filters?: Record<string, unknown> }
interface Colorway {
  handle?: string; title?: string; unlisted?: boolean | null; first_product_price?: number; product_line?: { mid?: unknown };
  media?: { src?: string }[]; variants?: { title?: string; available?: boolean }[];
}
/** The page data behind the shop's men's collections. One product is one color, and its line holds the garment and the names of the colors. */
const COLLECTIONS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['mens-tees', 'mens-henleys', 'mens-new-arrivals'], polo: ['mens-polos', 'mens-henleys'], shirt: ['mens-shirts', 'mens-outerwear'], knitwear: ['mens-sweaters', 'mens-sweats'],
  jacket: ['mens-outerwear', 'mens-casual-suiting', 'mens-sweaters', 'mens-new-arrivals'], trousers: ['mens-pants', 'mens-casual-suiting', 'mens-sweats'], jeans: ['mens-jeans'], shorts: ['mens-shorts', 'mens-swim'],
};
const GROUPS: Record<string, CategoryId> = {
  outerwear: 'jacket', tees: 'tshirt', henleys: 'tshirt', polos: 'polo', shirts: 'shirt', sweaters: 'knitwear', sweats: 'knitwear', jackets: 'jacket', coats: 'jacket', vests: 'jacket',
  jeans: 'jeans', pants: 'trousers', shorts: 'shorts', trunks: 'shorts', 'board shorts': 'shorts',
};
function kindOf(line: Line): CategoryId | null {
  const name = line.name ?? '';
  if (/\bsweatpants?\b/i.test(name)) return 'trousers';
  const kind = GROUPS[(line.fe_category_name ?? '').toLowerCase()] ?? null;
  return kind === 'jacket' && /\b(over)?shirt$/i.test(name) ? 'shirt' : kind;
}
const LENGTHS: Record<string, string> = { S: 'Short', R: 'Regular', L: 'Long' };
/** Suits carry a length letter: "40R". */
function sizeOf(text: string): { size: string; length?: string } {
  const suit = /^(\d{2})([SRL])$/.exec(text);
  return suit ? { size: suit[1]!, length: LENGTHS[suit[2]!]! } : { size: text };
}
/** Washes of denim are called "d035" or "raw". The shop also files each under a group such as "Blues", and that is what people look for. */
const CODE = /^([a-z]\d{3}|raw|rinse)$/i;
function colourOf(line: Line | undefined, handle: string | undefined): { colour: string; coded: boolean } {
  const found = Object.values(line?.colors ?? {}).flat().find((c) => c.handle === handle);
  const name = titleCase(plain(found?.name, 60));
  const group = plain(found?.group, 15).replace(/s$/, '');
  return CODE.test(name) && group ? { colour: `${group} (${name})`, coded: true } : { colour: name, coded: false };
}
/** Pictures are written as "cdnf:/name.jpg", which stands for the shop's files at Shopify. */
const pictureOf = (media: Colorway['media']): string | null => {
  const file = media?.map((m) => /^cdnf:(\/[^\s"<>]+)$/.exec(m.src ?? '')?.[1]).find(Boolean);
  return file ? `https://cdn.shopify.com/s/files/1/0123/5065/2473/files${file}` : null;
};
const lists: StoreLists = {
  categories: Object.keys(COLLECTIONS) as CategoryId[],
  async read(net, category) {
    const found = new Map<string, ListedPiece>();
    let problem: unknown;
    let answered = false;
    for (const handle of COLLECTIONS[category] ?? []) {
      let data: { products?: Colorway[] | null; product_lines?: Line[] | null } | null | undefined;
      try {
        const file = await net.get(`https://www.buckmason.com/page-data/collections/${handle}/page-data.json`, { types: /json/i });
        answered = true;
        data = (JSON.parse(file.text) as { result?: { data?: { collection?: typeof data } } } | null)?.result?.data?.collection;
      } catch (error) {
        if (error instanceof FetchProblem) { problem ??= error; if (error.code !== 'not_found') break; }
        continue;
      }
      const lines = new Map((data?.product_lines ?? []).map((line) => [String(line.mid), line]));
      for (const p of data?.products ?? []) {
        const line = lines.get(String(p.product_line?.mid));
        const { colour, coded } = colourOf(line, p.handle);
        const title = plain(coded ? line?.name : p.title);
        if (!line || !title || p.unlisted || line.gender !== 'm' || kindOf(line) !== category || !/^[\w-]+$/.test(p.handle ?? '')) continue;
        const url = `https://www.buckmason.com/products/${p.handle}`;
        const price = typeof p.first_product_price === 'number' && p.first_product_price > 0 ? p.first_product_price : null;
        const about = (key: string, noun = '') => [line.filters?.[key] ?? []].flat().map((w) => `${plain(w, 60)}${noun}`);
        const words = [...about('fit', ' fit'), ...about('fabric'), ...about('neck', ' neck'), ...about('hem', ' hem')];
        found.set(url, {
          url, title, brand: 'Buck Mason', category, imageUrl: pictureOf(p.media), currency: 'USD', ...(words.length ? { text: words.join('. ') } : {}),
          variants: (p.variants ?? []).map((v) => ({ colour, ...sizeOf(plain(v.title, 20)), price, availability: v.available === true ? 'in_stock' : v.available === false ? 'out_of_stock' : 'unknown' })),
        });
      }
    }
    if (!answered && problem) throw problem as Error;
    return [...found.values()];
  },
};

/** Uses the Markdown copy the shop publishes for tools, and its public page data for the garment sheet. */
const buckMason: StoreAdapter = {
  id: 'buckmason', label: 'Buck Mason', matches: onHost('buckmason.com'),
  canonical: (url) => `https://www.buckmason.com${url.pathname.replace(/\.md$/, '').replace(/\/$/, '')}`,
  async read(net, url, { light, fresh }) {
    const page = await net.get(`${url}.md`, { fresh });
    const sources: PageSource[] = [{ url, text: page.text, kind: 'page' }];
    if (!light) {
      try {
        const data = await net.get(`https://www.buckmason.com/page-data${new URL(url).pathname}/page-data.json`, { fresh });
        sources.push({ url, text: data.text, kind: 'data' });
      } catch (error) {
        // The product is still useful without its measurement sheet.
        if (!(error instanceof FetchProblem)) throw error;
      }
    }
    return sources;
  },
  parse(sources, url, fetchedAt) {
    const md = sources.find((s) => s.kind === 'page')?.text ?? '';
    const front = (key: string) => new RegExp(`^${key}:\\s*"?([^"\\n]*)"?\\s*$`, 'm').exec(md.split(/^---$/m)[1] ?? '')?.[1]?.trim() ?? '';
    const section = (name: string) => new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(md)?.[1] ?? '';
    const fact = (key: string) => plain(new RegExp(`^- ${key}:\\s*(.+)$`, 'mi').exec(section('Key facts'))?.[1] ?? '');
    const price = /^\$(\d+(?:\.\d{2})?)/.exec(fact('Price'));
    const colour = titleCase(plain(front('color'), 80));
    const title = plain(front('title'));
    const variant = (c: string, size: string, availability: ParsedVariant['availability'], amount: number | null, note = ''): ParsedVariant => ({ colour: c, size, price: amount, currency: 'USD', availability, note, url });
    const amount = price ? Number(price[1]) : null;

    let variants: ParsedVariant[] = [...section('Sizes').matchAll(/^- ([^:\n]+):\s*(.+)$/gm)].map((m) => variant(colour, plain(m[1], 20), /^in stock/i.test(m[2]!) ? 'in_stock' : /sold out|out of stock/i.test(m[2]!) ? 'out_of_stock' : 'unknown', amount));
    if (!variants.length) {
      const sizes = fact('Sizes offered').split(',').map((s) => s.trim()).filter(Boolean);
      variants = colourways(md).flatMap((c) => (sizes.length ? sizes : ['']).map((s) => variant(titleCase(c.name.toLowerCase().replace(title.toLowerCase(), '').trim()), s, c.available ? 'unknown' : 'out_of_stock', c.price, c.available ? 'Open the color to see stock by size.' : '')));
    }

    // The front matter files a piece under a wide group, such as "Outerwear", which the name makes clearer.
    const kind = kindOf({ name: title, fe_category_name: front('category') });
    const category = (kind === 'tshirt' || kind === 'knitwear') && /\bpolo\b/i.test(title) ? 'polo' : kind ?? undefined;
    const charts: ChartResult[] = [];
    const notes: string[] = [];
    let line: Line | undefined;
    const raw = sources.find((s) => s.kind === 'data')?.text;
    if (raw) {
      try {
        interface Sheet { handle?: string; sizing?: Record<string, unknown> }
        const data = (JSON.parse(raw) as { result?: { data?: { product?: Sheet & { product_line?: Line & Sheet }; productLine?: Line & Sheet } } }).result?.data;
        // The page of a whole line, with all its colors, holds the same sheet one step higher.
        const product = data?.product ?? data?.productLine;
        const sizing = product?.sizing ?? data?.product?.product_line?.sizing;
        if (product?.handle && !new URL(url).pathname.endsWith(`/${product.handle}`)) notes.push('The measurement sheet belonged to another product, so it was ignored.');
        else if (/\bwomen'?s\b/i.test(String(sizing?.title ?? '')) && !/\bwomen'?s\b/i.test(title)) notes.push('The shop attached the measurement sheet of a women\'s piece, so it was ignored.');
        else {
          line = data?.product?.product_line;
          for (const sheet of sizing ? (['garment', 'body'] as const) : []) {
            const html = String(sizing![`sizing_table_${sheet}`] ?? '');
            const $ = cheerio.load(html);
            if (!$('table').length) continue;
            const rows = rowsOf($, 'table');
            charts.push(parseChart(sheet === 'garment' ? sleevesFromShoulder(rows, 'in') : rows, { category: sheet === 'garment' ? category ?? categoryFrom(title) ?? undefined : undefined, context: plain(sizing![`measurement_copy_${sheet}`], 600) || `${sheet} measurements`, knownSizes: sizesOf(variants), colour, reliability: 'retailer_product' }));
          }
        }
      } catch {
        notes.push('The measurement sheet could not be read.');
      }
    }
    const fit = plain(section('Fit'), 400);
    const named = colourOf(line, new URL(url).pathname.split('/').at(-1));
    const product = assemble({
      retailer: 'buckmason', url, title: named.coded ? plain(line!.name) : title, brand: 'Buck Mason', category, country: 'US', currency: 'USD', variants, fetchedAt, notes, composition: fact('Fabric'), fitText: fit,
      imageUrl: /^https:\/\/cdn\.shopify\.com\//.test(front('image')) ? front('image') : null,
    }, `${fact('Fit')}. ${fit}. ${fact('Fabric')}`, charts);
    const label = (size: string) => { const s = sizeOf(size); return s.length ? `${s.size} ${s.length}` : s.size; };
    return {
      ...product, variants: product.variants.map((v) => ({ ...v, ...sizeOf(v.size), ...(named.coded ? { colour: named.colour } : {}) })),
      measurements: product.measurements.map((m) => ({ ...m, size: label(m.size) })), bodyRanges: product.bodyRanges.map((b) => ({ ...b, size: label(b.size) })),
    };
  },
  lists,
};

/** Colour pages listed on a product line page. */
export const colourways = (md: string): { name: string; url: string; price: number | null; available: boolean }[] =>
  [...md.matchAll(/^- \[([^\]]+)\]\((https:\/\/www\.buckmason\.com\/products\/[\w-]+)\) — \$(\d+(?:\.\d+)?), (available|sold out)/gm)].map((m) => ({ name: plain(m[1]), url: m[2]!, price: Number(m[3]), available: m[4] === 'available' }));

export default buckMason;
