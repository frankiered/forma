import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { NOT_A_GARMENT, categoryFrom, gtinFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

/** The shop's own sections. Each page holds the first 120 pieces, and robots.txt closes the pages after it. */
const SECTIONS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['t-shirts'], polo: ['polos'], shirt: ['shirts'], knitwear: ['sweaters'], jacket: ['jackets-coats', 'suits-blazers'], trousers: ['pants'], jeans: ['jeans'], shorts: ['shorts'],
};
/** Names begin with the color the shop files a piece under: "Black & White Striped Shirt". Only words from this list are taken. */
const COLOUR = '(?:(?:dark|light) )?(?:off-white|black|white|gr[ae]y|navy|blue|indigo|green|khaki|olive|brown|tan|beige|taupe|cream|red|burgundy|pink|orange|yellow|purple|silver|gold|multicolou?r)';
const LEADING = new RegExp(`^(?:SSENSE Exclusive )?(?:[\\w-]+-Pack )?(${COLOUR}(?:(?: & |, | and )${COLOUR})*) `, 'i');
/** Pieces that stand in these sections and are none of the garments. */
const SOMETHING_ELSE = /\b(suits?|tuxedos?|kilts?|skirts?|dress(es)?|jumpsuits?|coveralls?|leggings?|tights|tank tops?|bodysuits?)\b/i;

/** Every piece stands in the page as a schema.org Product with name, maker, price, picture and address. Sizes are only on its own page. */
function listed(html: string, wanted: CategoryId): ListedPiece[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(\{[^<]*\})<\/script>/g)].flatMap((m): ListedPiece[] => {
    if (!m[1]!.includes('"Product"')) return [];
    let p: { '@type'?: string; name?: string; brand?: { name?: string }; url?: string; image?: string | string[]; offers?: { price?: number | string; priceCurrency?: string; availability?: string; url?: string } };
    try {
      p = JSON.parse(m[1]!) as typeof p;
    } catch { return []; }
    const name = plain(p.name);
    const path = /\/en-us\/men\/product\/[\w%.-]+\/[\w%.-]+\/\d+/.exec(p.offers?.url ?? p.url ?? '')?.[0];
    const kind = categoryFrom(name);
    if (p['@type'] !== 'Product' || !name || !path || (kind ? kind !== wanted : NOT_A_GARMENT.test(name) || SOMETHING_ELSE.test(name))) return [];
    const price = Number(p.offers?.price);
    const image = [p.image].flat()[0];
    return [{
      url: ssense.canonical(new URL(path, 'https://www.ssense.com')), title: name, brand: plain(p.brand?.name, 80), category: wanted, currency: plain(p.offers?.priceCurrency, 3).toUpperCase(), imageUrl: image?.startsWith('https://') ? image : null,
      // "In stock" here speaks of the piece and not of a size, so the stock of a size stays unknown.
      variants: [{ colour: titleCase(LEADING.exec(name)?.[1] ?? ''), size: '', price: price > 0 ? price : null, availability: /OutOfStock|SoldOut/.test(p.offers?.availability ?? '') ? 'out_of_stock' : 'unknown' }],
    }];
  });
}

interface Sku { stock?: number; sku?: string; gtin?: string | null; size?: { name?: string }; measurements?: { metricName?: string; cm?: number }[] }
/** `sleeve_length` in words. The shop names what it measured, and the chart reader knows which of those this garment has. */
const inWords = (name: string) => { const words = name.replace(/_/g, ' ').trim().toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1); };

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

    const measured = new Set(skus.flatMap((s) => (s.measurements ?? []).filter((m) => typeof m.cm === 'number' && /^[a-z_ ]{3,30}$/i.test(m.metricName ?? '')).map((m) => m.metricName!)));
    const charts: ChartResult[] = [];
    if (measured.size) {
      const grid = [['', ...skus.map((s) => s.size!.name!)], ...[...measured].map((k) => [inWords(k), ...skus.map((s) => String(s.measurements?.find((m) => m.metricName === k)?.cm ?? ''))])];
      // Widths lie flat. The shop does not say so, but its chests of 45 to 68 cm fit nobody all the way around, and one tee was found with the same numbers as "flat chest width" at another shop.
      charts.push(parseChart(grid, { context: 'Garment measurements in cm', knownSizes: skus.map((s) => s.size!.name!), reliability: 'retailer_product', category: categoryFrom(linked?.name ?? '') ?? undefined }));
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
  lists: {
    categories: Object.keys(SECTIONS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      for (const section of SECTIONS[category] ?? []) {
        try {
          const { text } = await net.get(`https://www.ssense.com/en-us/men/${section}`);
          answered = true;
          const pieces = listed(text, category);
          // Two sections share the room, so that the second is not cut off by the first.
          for (const p of pieces.slice(0, Math.floor(150 / SECTIONS[category]!.length))) if (!found.has(p.url)) found.set(p.url, p);
        } catch (error) {
          problem ??= error;
          // A section that is gone for the season does not cost the others. After any other answer the shop is asked nothing more.
          if (!(error instanceof FetchProblem) || error.code !== 'not_found') break;
        }
      }
      if (problem && !answered) throw problem;
      return [...found.values()].slice(0, 150);
    },
  },
};

export default ssense;
