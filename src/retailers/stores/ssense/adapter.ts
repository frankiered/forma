import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { gtinFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';

const LISTING = 'https://www.ssense.com/en-us/men/t-shirts';
const PRODUCT_LINK = /href="(\/en-us\/men\/product\/([\w-]+)\/([\w-]+)\/\d+)"/g;

interface Sku { stock?: number; sku?: string; gtin?: string | null; size?: { name?: string }; measurements?: { metricName?: string; cm?: number }[] }
const LABELS: Record<string, string> = { chest: 'Chest', length: 'Length', shoulder: 'Shoulder', sleeve_length: 'Sleeve length' };

/** The page ships its data as Next.js flight chunks: JSON strings pushed onto `self.__next_f`. */
function flight($: cheerio.CheerioAPI): string {
  return $('script').toArray().flatMap((el) => {
    const m = /self\.__next_f\.push\((\[[\s\S]*\])\)\s*;?\s*$/.exec($(el).text().trim());
    if (!m) return [];
    try {
      const chunk: unknown = JSON.parse(m[1]!);
      return Array.isArray(chunk) && typeof chunk[1] === 'string' ? [chunk[1]] : [];
    } catch { return []; }
  }).join('');
}

/** The JSON array that follows `"key":` in a text, found by matching brackets outside strings. */
function arrayAfter(text: string, key: string): unknown[] {
  const start = text.indexOf(`"${key}":[`);
  if (start < 0) return [];
  const from = text.indexOf('[', start);
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) {
      try {
        const parsed: unknown = JSON.parse(text.slice(from, i + 1));
        return Array.isArray(parsed) ? parsed : [];
      } catch { return []; }
    }
  }
  return [];
}

const ssense: StoreAdapter = {
  id: 'ssense', label: 'SSENSE', matches: onHost('ssense.com'), canonical: withoutQuery,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url: page.url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const payload = flight($);
    const skus = arrayAfter(payload, 'variants').filter((v): v is Sku => typeof v === 'object' && v !== null && typeof (v as Sku).size?.name === 'string');
    const listed = linked?.variants[0];
    const description = linked?.description ?? '';
    const colour = titleCase(plain(/supplier colou?r:\s*([^\n\r]+)/i.exec(description)?.[1] ?? '', 80));
    const code = /"productCode":"([^"]{1,40})"/.exec(payload)?.[1] ?? '';

    const variants: ParsedVariant[] = skus.length
      ? skus.map((s) => ({
        colour, size: plain(s.size!.name, 20), price: listed?.price ?? null, currency: listed?.currency ?? '',
        availability: typeof s.stock === 'number' ? (s.stock > 0 ? 'in_stock' : 'out_of_stock') : 'unknown', note: '', url,
        ...(gtinFrom(s.gtin) ? { gtin: gtinFrom(s.gtin) } : {}),
      }))
      : (linked?.variants ?? []).map((v) => ({ ...v, colour: v.colour || colour }));

    const labels = Object.keys(LABELS).filter((k) => skus.some((s) => s.measurements?.some((m) => m.metricName === k && typeof m.cm === 'number')));
    const charts: ChartResult[] = [];
    if (labels.length) {
      const grid = [['', ...skus.map((s) => s.size!.name!)], ...labels.map((k) => [LABELS[k]!, ...skus.map((s) => String(s.measurements?.find((m) => m.metricName === k)?.cm ?? ''))])];
      charts.push(parseChart(grid, { context: 'Garment measurements in cm', knownSizes: skus.map((s) => s.size!.name!), reliability: 'retailer_product' }));
    }
    const notes = /"sizeWorn"/.test(payload) ? ['The page also gives the model\'s size and body measurements. Those describe the model, not the garment, and were not used.'] : [];
    const made = /"countryOrigin":\{"nameByLanguage":\{"en":"([^"]{1,60})"/.exec(payload)?.[1];
    if (made) notes.push(`Made in ${plain(made, 60)}.`);
    const composition = /"compositionByLanguage":\{"en":"([^"]{1,200})"/.exec(payload)?.[1] ?? linked?.composition ?? '';

    return assemble({
      retailer: 'ssense', url, title: linked?.name || plain($('h1').first().text()), brand: linked?.brand || plain(/"newBrand":\{"name":\{"en":"([^"]{1,80})"/.exec(payload)?.[1] ?? '', 80),
      reference: code, composition: composition.replace(/\.$/, ''), imageUrl: linked?.image ?? null, variants, fetchedAt, notes, fitText: description.slice(0, 400),
    }, description, charts);
  },
  async discover(net, query) {
    const page = await net.get(LISTING);
    const seen = new Set<string>();
    const found: { url: string; title: string }[] = [];
    for (const m of page.text.matchAll(PRODUCT_LINK)) {
      const url = `https://www.ssense.com${m[1]}`;
      if (seen.has(url)) continue;
      seen.add(url);
      found.push({ url, title: `${m[2]} ${m[3]}`.replace(/-/g, ' ') });
    }
    const brands = query.brands.map((b) => b.toLowerCase().replace(/\s+/g, ' '));
    const wanted = brands.length ? found.filter((c) => brands.some((b) => c.title.startsWith(b))) : found;
    return wanted.slice(0, 40);
  },
};

export default ssense;
