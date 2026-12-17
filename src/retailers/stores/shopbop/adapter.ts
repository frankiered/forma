import * as cheerio from 'cheerio';
import { categoryField, type CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, visibleText } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { NOT_A_GARMENT, categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedMeasurement, ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

interface Hydrated { colors?: { name?: string; inStock?: boolean; sizeSins?: string[] }[]; sizes?: { name?: string; sizeSins?: string[] }[] }
interface Listed {
  shortDescription?: string; designerName?: string; productDetailUrl?: string; gender?: string;
  colors?: { name?: string; inStock?: boolean; sizeSins?: string[]; archivedSizeSins?: string[]; colorPrice?: { price?: string }; imagesWithMetadata?: { src?: string }[] }[];
  sizes?: { name?: string; sizeSins?: string[] }[];
}
interface Listing { products: { product?: Listed }[] }

/** The page hands its own state to the browser as one JSON object. Read it as data and never run it. */
function stateOf(html: string): unknown {
  const start = html.indexOf('__shopbop_sca_hydrate__=');
  if (start < 0) return null;
  const from = html.indexOf('{', start);
  let depth = 0, inString = false;
  for (let i = from; i < html.length; i++) {
    const c = html[i]!;
    if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(from, i + 1)); } catch { return null; }
    }
  }
  return null;
}
const find = <T>(node: unknown, is: (n: Record<string, unknown>) => boolean): T | null => {
  if (typeof node !== 'object' || node === null) return null;
  const n = node as Record<string, unknown>;
  if (is(n)) return n as T;
  for (const v of Object.values(n)) { const hit = find<T>(v, is); if (hit) return hit; }
  return null;
};

const home = 'https://www.shopbop.com';
const imageHost = 'https://m.media-amazon.com/images/G/01/Shopbop/p';
/** The men's listings. Each page holds up to 100 pieces. A mixed list holds other garments too, so there only a name that says what it is counts. */
const LISTS: Partial<Record<CategoryId, { own?: string[]; mixed?: string[] }>> = {
  tshirt: { own: ['/men-clothing-shirts-polos/br/v=1/19211.htm', '/men-clothing-shirts-polos/br/v=1/19211.htm?offset=100'] },
  polo: { mixed: ['/men-clothing-shirts-polos/br/v=1/19211.htm', '/men-clothing-shirts-polos/br/v=1/19211.htm?offset=100'] },
  shirt: { own: ['/men-clothing-shirts/br/v=1/19207.htm', '/men-clothing-shirts/br/v=1/19207.htm?offset=100'] },
  knitwear: { own: ['/men-clothing-sweaters/br/v=1/19214.htm', '/men-clothing-sweatshirts/br/v=1/19215.htm'] },
  jacket: { own: ['/men-clothing-outerwear/br/v=1/19209.htm'], mixed: ['/men-clothing-suits-blazers/br/v=1/19213.htm'] },
  trousers: { own: ['/men-clothing-pants/br/v=1/19210.htm', '/men-clothing-pants/br/v=1/19210.htm?offset=100'] },
  jeans: { own: ['/men-clothing-jeans/br/v=1/19208.htm', '/men-clothing-jeans/br/v=1/19208.htm?offset=100'] },
  shorts: { own: ['/men-clothing-shorts/br/v=1/19212.htm', '/men-clothing-shorts/br/v=1/19212.htm?offset=100'] },
};
const MOST_LISTED = 150;
const MOST_PICTURES = 20;

/** Waist and leg in one name, such as 32X34, are a size and a length. */
const sized = (name: string) => { const m = /^(\d{2})\s?x\s?(\d{2})$/i.exec(name); return m ? { size: m[1]!, length: m[2]! } : { size: name }; };

function pieces(html: string, category: CategoryId, own: boolean): ListedPiece[] {
  const state = stateOf(html);
  const listing = find<Listing>(state, (n) => Array.isArray(n.products) && 'totalResults' in n);
  const currency = plain(find<{ currency?: string }>(state, (n) => typeof n.currency === 'string' && 'localeOfOrigin' in n)?.currency, 3);
  return (listing?.products ?? []).flatMap(({ product: p }): ListedPiece[] => {
    const title = plain(p?.shortDescription);
    const path = /^\/[^?#]+\/vp\/v=1\/\d+\.htm/.exec(p?.productDetailUrl ?? '')?.[0];
    const kind = categoryFrom(title);
    // The men's side only, with what it sells to everyone.
    if (!p || !title || !path || !/^(MENS|UNISEX)$/.test(p.gender ?? '') || (kind ? kind !== category : !own || NOT_A_GARMENT.test(title))) return [];
    const names = new Map((p.sizes ?? []).flatMap((s) => (s.sizeSins ?? []).map((sin) => [sin, plain(s.name, 20)] as const)));
    const variants = (p.colors ?? []).flatMap((c) => {
      const price = currency === 'USD' ? Number(/^\$([\d,]+(?:\.\d{2})?)$/.exec(c.colorPrice?.price ?? '')?.[1]?.replace(/,/g, '')) || null : null;
      const sizes = (c.sizeSins ?? []).filter((sin) => names.get(sin));
      // Stock is told for the color. Sizes that the shop has put away are gone.
      const gone = (sin: string) => c.inStock === false || !!c.archivedSizeSins?.includes(sin);
      return (sizes.length ? sizes : ['']).map((sin) => ({
        colour: titleCase(plain(c.name, 80)), ...sized(names.get(sin) ?? ''), price, availability: gone(sin) ? 'out_of_stock' as const : !sin && c.inStock ? 'in_stock' as const : 'unknown' as const,
      }));
    });
    const pictures = (p.colors ?? []).flatMap((c) => {
      const src = c.imagesWithMetadata?.find((i) => /^\/[\w/.-]+\.jpg$/.test(i.src ?? ''))?.src;
      return src ? [{ colour: titleCase(plain(c.name, 80)), imageUrl: `${imageHost}${src.replace(/\.jpg$/, '._QL90_UX564_.jpg')}` }] : [];
    });
    return [{
      url: `${home}${path}`, title, brand: plain(p.designerName, 80), category, currency, variants: variants.slice(0, 120),
      imageUrl: pictures[0]?.imageUrl ?? null, ...(pictures.length > 1 ? { pictures: pictures.slice(0, MOST_PICTURES) } : {}),
    }];
  });
}

const IN = 2.54;
/**
 * What the shop measures on the one size it has in its studio: "Measurements from size M", then "Chest: 44in / 112cm". Widths go all the way around,
 * but a few pages give them as the piece lies flat (RAILS: "Chest: 22.75in"). Nobody has a chest of 75 cm or less all the way around, and no leg opens
 * less than 22 cm around, so the number itself says which of the two it is.
 */
const MEASURED: Record<string, { field: string; flatUpTo?: number }> = {
  chest: { field: 'chest', flatUpTo: 75 }, waist: { field: 'trouserWaistband', flatUpTo: 60 }, hip: { field: 'hip', flatUpTo: 70 }, 'leg opening': { field: 'legOpening', flatUpTo: 22 },
  length: { field: 'frontLength' }, sleeve: { field: 'sleeveLength' }, rise: { field: 'frontRise' }, inseam: { field: 'inseam' },
};
const LEGS: CategoryId[] = ['trousers', 'jeans', 'shorts'];
/** Longer than any sleeve from the shoulder, so it starts at the center of the back. Most makers here are measured that way, and a few are not. */
const FROM_THE_BACK = 73;
function oneSize($: cheerio.CheerioAPI, category: CategoryId | null, sold: string[]): ParsedMeasurement[] {
  const block = $('dt').filter((_, el) => /^Measurements from size /i.test($(el).text().trim())).first();
  const size = sold.find((s) => s.toLowerCase() === block.text().trim().replace(/^Measurements from size /i, '').toLowerCase());
  if (!size) return [];
  return block.next('dd').find('span').toArray().flatMap((el): ParsedMeasurement[] => {
    const text = $(el).text().trim();
    const [, label, inches] = /^([a-z ]{3,20}):\s*(\d{1,3}(?:\.\d+)?)\s?in\b/i.exec(text) ?? [];
    const known = MEASURED[label?.toLowerCase() ?? ''];
    const leg = LEGS.includes(category as CategoryId);
    if (!known || !inches || (label!.toLowerCase() === 'waist' && !leg)) return [];
    const full = Number(inches) * IN;
    const around = known.flatUpTo !== undefined && full > known.flatUpTo;
    // A shirt and a jacket have one length here, the one at the back.
    const field = known.field === 'frontLength' && category && !categoryField(category, 'frontLength') ? 'backLength' : known.field;
    return [{
      size, field, cm: Math.round((around ? full / 2 : full) * 100) / 100, originalValue: Number(inches), originalUnit: 'in', method: around ? 'circumference_halved' : 'flat_retailer',
      landmark: known.field === 'frontLength' ? 'unknown' : known.field === 'sleeveLength' && full > FROM_THE_BACK ? 'different' : 'similar', reliability: 'retailer_product', excerpt: `Size ${size}, ${text}`,
    }];
  });
}
/**
 * The maker's own size table, which does not say whom or what it measures. "M is a chest of 38 to 40" is a body, and so is a table where a 31 has a waist
 * of 31. One number an inch or two above the size can be the waistband: FRAME heads such a table "Product Measurements" in its own shop. That one is left out.
 */
function makersTable($: cheerio.CheerioAPI, brand: string, sold: string[]): ChartResult[] {
  const table = $('table[data-testid="brand-measurement-table"]').first();
  if (!table.length) return [];
  // Turned on its side, so that sizes such as 31 stand in a row of sizes and not among numbers.
  const [head, ...rows] = rowsOf($, table[0]!);
  const kept = rows.filter((r) => sold.some((s) => s.toLowerCase() === r[0]?.toLowerCase()));
  // "31 is for a waist of 31" only says the label again.
  const columns = (head ?? []).map((label, i) => ({ label, cells: kept.map((r) => r[i] ?? '') })).slice(1);
  const told = columns.filter((c) => !kept.every((r, i) => r[0] === c.cells[i]));
  const body = told.length < columns.length || columns.some((c) => /^(chest|waist)/i.test(c.label) && c.cells.some((x) => /\d\s*[-–]\s*\d/.test(x)));
  return kept.length && told.length && body ? [parseChart([['', ...kept.map((r) => r[0]!)], ...told.map((c) => [c.label, ...c.cells])], { context: `${brand} size guide`, knownSizes: sold, reliability: 'retailer_generic', kind: 'body' })] : [];
}

const shopbop: StoreAdapter = {
  id: 'shopbop', label: 'Shopbop', matches: onHost('shopbop.com'),
  canonical: (url) => `https://${url.host}${url.pathname}`,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url: page.url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const html = sources[0]?.text ?? '';
    const $ = cheerio.load(html);
    const linked = linkedProduct($, url);
    const state = find<Hydrated>(stateOf(html), (n) => Array.isArray(n.colors) && Array.isArray(n.sizes));
    const lines = visibleText($).split('\n');
    const afterLabel = (label: RegExp) => { const i = lines.findIndex((l) => label.test(l)); return i >= 0 ? plain(lines[i + 1] ?? '', 60) : ''; };
    const names = new Map((state?.sizes ?? []).flatMap((s) => (s.sizeSins ?? []).map((sin) => [sin, plain(s.name, 20)] as const)));
    const variants: ParsedVariant[] = (linked?.variants ?? []).flatMap((v) => {
      const colour = state?.colors?.find((c) => c.name?.toLowerCase() === v.colour.toLowerCase());
      const sizes = (colour?.sizeSins ?? []).map((sin) => names.get(sin)).filter((s): s is string => !!s);
      if (!colour || !sizes.length) return [v];
      const stock = colour.inStock === false ? 'out_of_stock' : 'unknown';
      return sizes.map((size) => ({ ...v, ...sized(size), availability: stock, note: stock === 'unknown' ? 'The shop lists stock by color, not by size.' : '' }));
    });
    const brand = linked?.brand ?? '';
    const sold = [...new Set(names.values())];
    const category = categoryFrom(linked?.name ?? '');
    const label = (name: string) => { const s: { size: string; length?: string } = sized(name); return s.length ? `${s.size} ${s.length}` : s.size; };
    const measured = oneSize($, category, sold).map((m) => ({ ...m, size: label(m.size) }));
    const charts = [...(measured.length ? [{ measurements: measured, bodyRanges: [], rejected: [], questions: [] }] : []), ...makersTable($, brand, sold)];
    const fit = plain($('[data-testid="fit-info-fit"]').first().text(), 200);
    const text = lines.join('\n');
    const shell = lines.find((l) => /^Shell:\s*\d/i.test(l))?.replace(/^Shell:\s*/i, '');
    return assemble({
      retailer: 'shopbop', url, title: linked?.name ?? '', brand, variants, fetchedAt, imageUrl: linked?.image ?? null, fitText: [fit, linked?.description ?? ''].filter(Boolean).join(' ').slice(0, 400),
      reference: /\/vp\/v=1\/(\d+)\.htm/.exec(url)?.[1] ?? '', styleCode: afterLabel(/^Style #$/) || undefined, composition: shell,
    }, text, charts);
  },
  lists: {
    categories: Object.keys(LISTS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      const { own = [], mixed = [] } = LISTS[category] ?? {};
      let problem: unknown;
      let answered = false;
      for (const at of [...own, ...mixed]) {
        try {
          const page = await net.get(`${home}${at}`);
          answered = true;
          for (const p of pieces(page.text, category, own.includes(at))) if (!found.has(p.url) && found.size < MOST_LISTED) found.set(p.url, p);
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

export default shopbop;
