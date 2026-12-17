import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { NOT_A_GARMENT, categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

const isProductPath = (path: string) => /^\/p\/[^/]+\.html$/i.test(path);
const WORDS: Record<string, string> = { small: 'S', medium: 'M', large: 'L' };

interface Data {
  price?: { sales?: { value?: number; currency?: string } };
  variationAttributes?: { attributeId?: string; values?: { displayValue?: string; selected?: boolean }[] }[];
  variantsAvailabilityModels?: { size?: string; available?: boolean }[];
  fitAndSizing?: string; featuresAndDetails?: string;
}

/** The men's listings and how many tiles to ask of each, in the form of the shop's own page links. A tile takes about 70 KB, so a full page of 48 does not fit in what one search may read. */
const LISTS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['tshirts/?start=0&sz=40'],
  polo: ['polos/?start=0&sz=40'],
  shirt: ['shirts/?start=0&sz=40'],
  knitwear: ['sweaters/?start=0&sz=40'],
  jacket: ['coats-jackets/?start=0&sz=20', 'blazers/?start=0&sz=10'],
  trousers: ['pants/?start=0&sz=40'],
  jeans: ['denim/?start=0&sz=40'],
};
const MOST_LISTED = 150;

/** One tile for each color, and each color has its own address. The "Sold out" line is hidden in every tile, so it says nothing about stock. */
function pieces(html: string, category: CategoryId): ListedPiece[] {
  const currency = /"currency":\s*"([A-Z]{3})"/.exec(html)?.[1] ?? '';
  return html.split(/<section\s+class="b-product_tile /).slice(1).flatMap((tile): ListedPiece[] => {
    const title = plain(/data-product-name="([^"]*)"/.exec(tile)?.[1]);
    const path = /href="(\/p\/[^"?#/]+\.html)/.exec(tile)?.[1];
    const kind = categoryFrom(title);
    if (!title || !path || (kind ? kind !== category : NOT_A_GARMENT.test(title) || /\bwaistcoats?\b/i.test(title))) return [];
    const names = [...new Set([...tile.matchAll(/data-color-name="([^"]*)"/g)].map((m) => m[1]!))];
    const colour = /&quot;variant&quot;:&quot;(.*?)&quot;/.exec(tile)?.[1] ?? (names.length === 1 ? names[0] : '');
    const prices = new Map([...tile.matchAll(/data-tau-price="(list|new)"\s*>\s*\$([\d,]+(?:\.\d{2})?)\s*</g)].map((m) => [m[1], Number(m[2]!.replace(/,/g, ''))]));
    const picture = /https:\/\/cdn\.media\.amplience\.net\/i\/rb\/[\w%./-]+/.exec(tile)?.[0];
    return [{
      url: `https://www.rag-bone.com${path}`, title, brand: 'rag & bone', category, currency, imageUrl: picture ? `${picture}?$medium$&fmt=auto` : null,
      variants: [{ colour: titleCase(plain(colour, 80)), size: '', price: currency === 'USD' ? prices.get('new') || prices.get('list') || null : null, availability: 'unknown' }],
    }];
  });
}

/** The product page carries schema.org data and a data-product attribute with stock by size for the open color. */
const ragAndBone: StoreAdapter = {
  id: 'ragandbone', label: 'rag & bone', matches: onHost('rag-bone.com'),
  canonical: (url) => `https://${url.host}${url.pathname}`,
  async read(net, url, { fresh }) {
    if (!isProductPath(new URL(url).pathname)) throw new FetchProblem('not_found', 'That link is not a product page. Open the product itself.');
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    let data: Data = {};
    try {
      data = JSON.parse($('[data-product]').first().attr('data-product') ?? '{}') as Data;
    } catch { /* not product data, so nothing from it is claimed */ }
    const lines = (html?: string) => (html ?? '').split(/<\/?br\s*\/?>/i).map((l) => plain(l.replace(/&bull;|^\s*•/g, ''), 400)).filter(Boolean);
    const colour = titleCase(plain(data.variationAttributes?.find((a) => a.attributeId === 'color')?.values?.find((v) => v.selected)?.displayValue, 80));
    const price = data.price?.sales?.value ?? linked?.variants[0]?.price ?? null;
    const known = (data.variantsAvailabilityModels ?? []).filter((m) => m.size);
    const variants: ParsedVariant[] = known.length
      ? known.map((m) => ({ colour, size: plain(m.size, 20), price, currency: 'USD', availability: m.available === true ? 'in_stock' : m.available === false ? 'out_of_stock' : 'unknown', note: '', url }))
      : (linked?.variants ?? []).map((v) => ({ ...v, currency: v.currency || 'USD' }));

    const notes: string[] = [];
    const charts: ChartResult[] = [];
    const sizing = lines(data.fitAndSizing).find((l) => /^size \w+:/i.test(l));
    const m = /^size (\w+):\s*(.+)$/i.exec(sizing ?? '');
    if (m) {
      const size = WORDS[m[1]!.toLowerCase()] ?? m[1]!.toUpperCase();
      // The line never says flat or around. Below 28 inches only a flat width makes sense, from 34 only a full circumference. In between, the widths are left out.
      const chest = Number(/\bchest\s*:?\s*(\d+(?:\.\d+)?)/i.exec(m[2]!)?.[1] ?? 0);
      const kind = chest >= 34 ? 'garment_loop' : 'garment_flat';
      const unclear = chest >= 28 && chest < 34;
      const parts = m[2]!.split(/,\s*/).filter((l) => !unclear || !/chest|sweep|waist|hem/i.test(l));
      // A sleeve of 14 to 20 inches is too long for a tee and too short for an arm: it began at the center of the back.
      const rows = parts.map((l) => l.replace(/\bsleeve(?: length)?\b(?=\s*:?\s*(?:1[4-9]|20)(?:\.\d+)?\b)/i, 'sleeve from center back'));
      charts.push(parseChart(rows.join('\n'), { category: categoryFrom(linked?.name ?? '') ?? undefined, size, unit: 'in', kind, reliability: 'retailer_product', context: `Garment measurements, size ${size}, in inches` }));
      notes.push(`The shop measures only size ${size}.${kind === 'garment_loop' ? ' Its chest figure is read as measured around the garment, because a flat width of that size would not fit a person.' : unclear ? ' Its widths could be flat or around the garment, so they were left out.' : ''}`);
    }
    const details = lines(data.featuresAndDetails).join('. ');
    const fit = lines(data.fitAndSizing).filter((l) => !/^model is/i.test(l)).join('. ');
    return assemble({
      retailer: 'ragandbone', url, title: linked?.name ?? '', brand: 'rag & bone', country: 'US', currency: 'USD', variants, fetchedAt, notes,
      imageUrl: linked?.image ?? null, fitText: fit.slice(0, 400),
    }, `${linked?.description ?? ''}. ${details}. ${fit}`, charts);
  },
  lists: {
    categories: Object.keys(LISTS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      for (const at of LISTS[category] ?? []) {
        try {
          const page = await net.get(`https://www.rag-bone.com/mens/${at}`);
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
export default ragAndBone;
