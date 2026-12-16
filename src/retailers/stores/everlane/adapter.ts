import type { CheerioAPI } from 'cheerio';
import { shopifyStore, type ShopifyProduct } from '@/retailers/shopify';
import type { StoreAdapter } from '@/retailers/contract';
import { parseChart } from '@/server/import/chart';

/** The size guide holds a body table and a garment table, each with an inches and a centimeters block. Only inches are read. */
function guideCharts($: CheerioAPI, sizes: string[]) {
  const read = (kind: 'size-guide' | 'garment') => {
    const table = $(`table[data-table="${kind}"]`).first();
    const head = table.find('thead tr').first().find('th').toArray().map((c) => $(c).text().replace(/\s+/g, ' ').trim());
    const body = table.find('tbody[data-measurements="inches"] tr').toArray().map((tr) => $(tr).find('td').toArray().map((c) => $(c).text().replace(/\s+/g, ' ').trim()));
    if (!head.length || !body.length) return [];
    const context = kind === 'garment' ? 'Garment measurements, in inches' : 'Body measurements, in inches';
    return [parseChart([head, ...body], { context, knownSizes: sizes, reliability: 'retailer_product' })];
  };
  return [...read('size-guide'), ...read('garment')];
}

const base = shopifyStore({
  id: 'everlane', label: 'Everlane', host: 'everlane.com', brand: 'Everlane',
  // Everlane titles carry the color after a bar: "The Essential Organic Crew | White".
  colourFrom: (p) => /\|\s*([^|]+)$/.exec(p.title ?? '')?.[1]?.trim() ?? '',
  charts: ($, sizes) => guideCharts($, sizes),
});

const tags = (text: string): string[] => {
  try { return ((JSON.parse(text) as ShopifyProduct & { tags?: string[] }).tags ?? []).map((t) => t.toLowerCase()); } catch { return []; }
};

const everlane: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const p = base.parse(sources, url, fetchedAt);
    // The shop files tees under "Knit Tops". Its own subcategory tag says which of those are tees.
    const t = tags(sources.find((s) => s.kind === 'data')?.text ?? '');
    return t.includes('subcategory: tees and tanks') && !/\b(tank|sleeveless)\b/i.test(p.title) ? { ...p, category: 'tshirt' } : p;
  },
};
export default everlane;
