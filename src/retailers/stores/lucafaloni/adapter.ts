import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { gtinFrom, plain, titleCase } from '@/server/import/facts';
import type { Availability, ParsedVariant } from '@/server/import/types';
import { colourMatches } from '@/server/search/query';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);
const FIBRES = 'cotton|cashmere|silk|linen|wool|merino|polyester|elastane|viscose|modal|lyocell|nylon|polyamide|hemp|spandex';
const ORIGIN = 'https://lucafaloni.com';

/** The page data the framework writes into script tags: every chunk is a quoted string, joined in order. */
function flight(html: string): string {
  return [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => {
    try {
      return JSON.parse(m[1]!) as string;
    } catch { return ''; }
  }).join('');
}

/** The JSON value that starts at `start`, which must be a bracket or a brace. */
function valueAt(text: string, start: number): unknown {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch { return null; }
    }
  }
  return null;
}
const after = (text: string, key: string, from = 0): number => { const i = text.indexOf(key, from); return i < 0 ? -1 : i + key.length; };

/** schema.org nodes of the page, flattened. */
function nodesOf($: cheerio.CheerioAPI): Node[] {
  const out: Node[] = [];
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const top = JSON.parse($(el).text()) as unknown;
      for (const n of Array.isArray(top) ? top : [top]) if (isNode(n)) out.push(n, ...(Array.isArray(n['@graph']) ? n['@graph'].filter(isNode) : []));
    } catch { /* not valid JSON, so not evidence */ }
  }
  return out;
}
const typed = (n: Node, type: string) => [n['@type']].flat().includes(type);

/** "Italian cotton (85%) &amp; cashmere (15%)" becomes "85% cotton, 15% cashmere", and only when the shares add up to 100. */
function compositionOf(flightText: string): string {
  for (const li of flightText.matchAll(/(?:<|\\u003c)li(?:>|\\u003e)([^<\\]{3,200}?)(?:<|\\u003c)\/li/g)) {
    const text = li[1]!.replace(/&amp;/g, '&');
    const parts = [...text.matchAll(new RegExp(`(${FIBRES})\\s*\\((\\d{1,3})%\\)`, 'gi'))];
    if (parts.length && parts.reduce((sum, m) => sum + Number(m[2]), 0) === 100) return parts.map((m) => `${m[2]}% ${m[1]!.toLowerCase()}`).join(', ');
  }
  return '';
}

/** The size guide that the product names, as rows ready for the chart reader. */
function guideChart(text: string, groupId: string, sizes: string[]): ChartResult | null {
  const named = [...text.matchAll(/"product_size_guide":(\[[^\]]*\]),"productSku":"([^"]+)"/g)];
  const mine = named.find((m) => m[2] === groupId) ?? (named.length === 1 ? named[0] : undefined);
  let uid = '';
  try {
    uid = plain((JSON.parse(mine?.[1] ?? '[]') as { uid?: string }[])[0]?.uid, 120);
  } catch { /* no guide named */ }
  const start = after(text, '"sizeGuideData":');
  const guides = start < 0 ? null : valueAt(text, start);
  const items = isNode(guides) && isNode(guides.content) && Array.isArray(guides.content.items) ? guides.content.items.filter(isNode) : [];
  const guide = uid ? items.find((g) => g.sizeguide_uid === uid) : undefined;
  const table = Array.isArray(guide?.table_CM) && isNode(guide.table_CM[0]) && isNode(guide.table_CM[0].table) ? guide.table_CM[0].table : null;
  if (!guide || !table) return null;
  const cells = (row: unknown): string[] => (isNode(row) && Array.isArray(row.body) ? row.body : Array.isArray(row) ? row : []).map((c) => (isNode(c) ? String(c.value ?? '') : ''));
  const size = (s: string) => (s.split('\n')[0] ?? '').trim().replace(/^([2-5])XL$/i, (_, n: string) => `${'X'.repeat(Number(n))}L`.toUpperCase());
  const rows = [['', ...cells(table.thead).slice(1).map(size)], ...(Array.isArray(table.tbody) ? table.tbody : []).map((r) => {
    const [label = '', ...values] = cells(r);
    return [plain(label.replace(/^\d+\s*\n/, ''), 60), ...values.map((v) => plain(v, 12))];
  })];
  const notes = Array.isArray(guide.descriptions) ? JSON.stringify(guide.descriptions).match(/"text":"([^"]*)"/g)?.map((t) => t.slice(8, -1)).join(' ') ?? '' : '';
  // The table is the shop's centimeter table, and its notes say each number is a width across the flat garment.
  return parseChart(rows, { kind: 'garment_flat', unit: 'cm', knownSizes: sizes, context: `Garment measurements. ${plain(notes, 400)}`, reliability: 'retailer_generic' });
}

const stockOf = (v: unknown): Availability => (v === 'yes' ? 'in_stock' : v === 'no' ? 'out_of_stock' : 'unknown');

const lucaFaloni: StoreAdapter = {
  id: 'lucafaloni', label: 'Luca Faloni', matches: onHost('lucafaloni.com'),
  // The US storefront is the one the prices and sizes are read from, whichever region the link came from.
  canonical(url) {
    const slug = /^\/(?:[a-z]{2}\/[a-z]{2}\/)?shop\/([^/?#]+)/.exec(url.pathname)?.[1];
    return slug ? `${ORIGIN}/en/us/shop/${slug}` : `${ORIGIN}${url.pathname.replace(/\/$/, '')}`;
  },
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const html = sources.find((s) => s.kind === 'page')?.text ?? '';
    const $ = cheerio.load(html);
    const nodes = nodesOf($);
    const group = nodes.find((n) => typed(n, 'ProductGroup'));
    const item = nodes.find((n) => typed(n, 'Product')) ?? group ?? {};
    const offer = (Array.isArray(item.offers) ? item.offers[0] : item.offers) as Node | undefined;
    const price = Number(isNode(offer) ? offer.price : NaN);
    const currency = isNode(offer) ? plain(offer.priceCurrency, 3).toUpperCase() : '';
    const colour = titleCase(plain(item.color, 80));
    const text = flight(html);
    const groupId = plain(group?.productGroupID, 60);
    const sku = plain(item.sku, 60);

    // The product's own size list is the one whose stock numbers start with its sku. Other lists belong to related products.
    const lists = [...text.matchAll(/"items":(?=\[\{"ean")/g)].map((m) => valueAt(text, m.index! + m[0].length)).filter(Array.isArray) as Node[][];
    const own = lists.find((l) => sku && l.some((i) => String(i.sku ?? '').startsWith(sku))) ?? (lists.length === 1 ? lists[0] : undefined) ?? [];
    const variant = (size: string, stock: Availability, ean: unknown, note = ''): ParsedVariant => ({
      colour, size, price: Number.isFinite(price) && price > 0 ? price : null, currency, availability: stock, note, url,
      ...(gtinFrom(ean) ? { gtin: gtinFrom(ean) } : {}),
    });
    const variants = own.length ? own.slice(0, 40).map((i) => variant(plain(i.name, 20), stockOf(i.stock), i.ean)).filter((v) => v.size)
      : [variant('', 'unknown', undefined, 'The page lists stock by color, not by size.')];

    const composition = compositionOf(text);
    const description = plain(item.description ?? group?.description, 2000);
    const images = (Array.isArray(item.image) ? item.image : [item.image]).filter((i): i is string => typeof i === 'string' && i.startsWith('https://')).slice(0, 12);
    const chart = guideChart(text, groupId, variants.map((v) => v.size).filter(Boolean));
    return assemble({
      retailer: 'lucafaloni', url, title: plain(item.name ?? group?.name), brand: plain(isNode(item.brand) ? item.brand.name : item.brand, 80) || 'Luca Faloni', country: 'US', currency, variants, fetchedAt,
      composition: composition || undefined, images, imageUrl: images[0] ?? null, fitText: description.slice(0, 400),
    // Fibre shares in the loose sentences are left out: "85% extra-long cotton and 15% cashmere" must not read as 15% cashmere.
    }, `${description.replace(/\d{1,3}(?:\.\d)?\s?%/g, '')}. ${[...text.matchAll(/(?:<|\\u003c)li(?:>|\\u003e)([^<\\]{3,200}?)(?:<|\\u003c)\/li/g)].map((m) => m[1]!.replace(/\d{1,3}\s?%/g, '')).join('. ')}`, chart ? [chart] : []);
  },
  /** One request: the t-shirt listing. Links only; long sleeves only when asked for. */
  async discover(net, q) {
    const page = await net.get(`${ORIGIN}/en/us/shop/t-shirts`);
    const $ = cheerio.load(page.text);
    const wantsLong = q.terms.some((t) => /long/i.test(t));
    const out: Candidate[] = [];
    for (const card of $('[data-slot="card"]').toArray()) {
      const label = plain($(card).attr('aria-label'), 160);
      const slug = /^\/en\/us\/shop\/([\w-]+)$/.exec($(card).find('a[href^="/en/us/shop/"]').first().attr('href') ?? '')?.[1];
      if (!slug || !/\bt-?shirt/i.test(label) || /polo/i.test(label)) continue;
      if (!wantsLong && /long[- ]sleeve/i.test(`${label} ${slug}`)) continue;
      if (q.colours.length && !q.colours.some((c) => colourMatches(c, label))) continue;
      if (!out.some((c) => c.url.endsWith(`/${slug}`))) out.push({ url: `${ORIGIN}/en/us/shop/${slug}`, title: label });
    }
    return out.slice(0, 12);
  },
};

export default lucaFaloni;
