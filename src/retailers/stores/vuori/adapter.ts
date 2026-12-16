import * as cheerio from 'cheerio';
import type { PageSource, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, sizesOf } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { categoryFrom, plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The page's own data block holds the size guide as `productSizeChart`: one row per body measure, one cell per size. */
function guideOf(page: string): Node | null {
  const $ = cheerio.load(page);
  try {
    const data: unknown = JSON.parse($('script#__NEXT_DATA__').first().text());
    const found = (v: unknown, depth: number): Node | null => {
      if (!isNode(v) || depth > 6) return null;
      if (isNode(v.productSizeChart)) return v.productSizeChart;
      for (const child of Object.values(v)) {
        const hit = found(child, depth + 1);
        if (hit) return hit;
      }
      return null;
    };
    return found(data, 0);
  } catch {
    return null;
  }
}

function bodyChart(guide: Node, knownSizes: string[]): ChartResult[] {
  if (!Array.isArray(guide.rows)) return [];
  const rows = guide.rows.filter(isNode).filter((r) => Array.isArray(r.cells));
  return rows.flatMap((row) => {
    const cells = (row.cells as unknown[]).filter(isNode);
    const sizes = cells.map((c) => plain(c.size, 20));
    if (!sizes.length || sizes.some((s) => !s)) return [];
    const label = plain(row.displayLabel, 40);
    // The guide is for the whole men's range and says "to fit your body", so it is a body chart, never garment numbers.
    return [parseChart([['', ...sizes], [`${label} (in)`, ...cells.map((c) => plain(c.in, 20))]], { unit: 'in', kind: 'body', knownSizes, reliability: 'retailer_generic', context: `${plain(guide.heading, 60)} body measurements, inches` })];
  });
}

/** Vuori's shop is a script-built storefront, but each page carries standard schema.org data and its size guide. */
const vuori: StoreAdapter = {
  id: 'vuori', label: 'Vuori', matches: onHost('vuoriclothing.com'),
  canonical: (url) => `https://${url.host}${url.pathname.replace(/\/$/, '')}`,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url, text: page.text, kind: 'page' } satisfies PageSource];
  },
  parse(sources, url, fetchedAt) {
    const text = sources.find((s) => s.kind === 'page')?.text ?? '';
    const $ = cheerio.load(text);
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    const guide = guideOf(text);
    const charts = guide ? bodyChart(guide, sizesOf(variants)) : [];
    const notes = guide ? [] : ['The size guide was not in the page, so there is no body chart.'];
    const title = linked?.name || plain($('h1').first().text());
    return assemble({
      retailer: 'vuori', url, title, brand: linked?.brand || 'Vuori', country: 'US', currency: 'USD', variants, fetchedAt, notes, composition: linked?.composition,
      imageUrl: linked?.image ?? null, category: categoryFrom(title) ?? undefined, fitText: linked?.description.slice(0, 400) ?? '',
    }, linked?.description ?? '', charts);
  },
};

export default vuori;
