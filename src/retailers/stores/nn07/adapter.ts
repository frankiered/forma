import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The page carries its own state as one JSON assignment. Only `page.data`, the product being shown, is used. */
function pageProduct($: cheerio.CheerioAPI): Node | null {
  for (const el of $('script:not([src])').toArray()) {
    const text = $(el).text();
    const at = text.indexOf('window.__INITIAL_STATE__=');
    if (at < 0) continue;
    try {
      const state: unknown = JSON.parse(text.slice(at + 25).trim().replace(/;$/, '').replace(/([:[,])undefined\b/g, '$1null'));
      const data = isNode(state) && isNode(state.page) ? state.page.data : null;
      return isNode(data) ? data : null;
    } catch { /* not the state we know, so it is not evidence */ }
  }
  return null;
}

const nn07: StoreAdapter = {
  id: 'nn07', label: 'NN.07', matches: onHost('nn07.com'),
  // The shop has one storefront per region. The US one quotes dollars.
  canonical: (url) => `https://www.nn07.com/en/us/${url.pathname.replace(/^\/[a-z]{2}\/[a-z]{2}\//, '').replace(/^\//, '').replace(/\/$/, '')}`,
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  /** The shop's own sitemap lists every product address. Tees are the ones whose address says so. */
  async discover(net, query) {
    if (query.category !== 'tshirt') return [];
    const map = await net.get('https://www.nn07.com/en/us/sitemap.xml', { types: /xml/i });
    return [...map.text.matchAll(/<loc>(https:\/\/www\.nn07\.com\/en\/us\/([\w-]+))<\/loc>/g)]
      .filter((m) => /(^|-)(tee|t-shirt)(-|$)/.test(m[2]!)).slice(0, 30).map((m) => ({ url: m[1]!, title: titleCase(m[2]!.replace(/-/g, ' ')) }));
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    // Each color has its own page, and the product data lists them all with the address of each.
    const offerUrls = $('script[type="application/ld+json"]').toArray().flatMap((el) => [...$(el).text().matchAll(/"offers"\s*:\s*\{[^{}]*?"url"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!));
    const all = linked?.variants ?? [];
    const here = withoutQuery(new URL(url));
    const own = offerUrls.length === all.length ? all.flatMap((v, i) => (withoutQuery(new URL(offerUrls[i]!, url)) === here ? [{ ...v, url: here }] : [])) : all;
    const variants = own.map((v) => ({ ...v, colour: titleCase(plain(v.colour.replace(/\s*#\d+$/, ''), 80)) }));
    const data = pageProduct($);
    const attributes = isNode(data?.customAttributes) ? data.customAttributes : {};
    const text = (key: string) => (typeof attributes[key] === 'string' ? (attributes[key] as string) : '');
    const type = isNode(attributes.saProductType) ? plain(attributes.saProductType.displayText, 40) : '';

    const notes: string[] = [];
    const sizes = [...new Set(variants.map((v) => v.size).filter(Boolean))];
    const ours = new Set($('script[type="application/ld+json"]').toArray().flatMap((el) => [...$(el).text().matchAll(/"sku"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!)));
    const owns = Array.isArray(data?.variations) && data.variations.some((x) => isNode(x) && typeof x.sku === 'string' && ours.has(x.sku));
    let charts: ReturnType<typeof parseChart>[] = [];
    if (data && Array.isArray(data.measurementChart) && data.measurementChart.length) {
      if (!owns) notes.push('The measurements on the page belong to another product, so they were ignored.');
      else {
        const rows = (data.measurementChart as unknown[]).filter(isNode).map((r) => ({ label: plain(r.key, 60), cells: (Array.isArray(r.data) ? r.data : []).filter(isNode) }));
        const header = [...new Set(rows.flatMap((r) => r.cells.map((c) => plain(c.key, 20))))];
        const grid = [['Size', ...header], ...rows.map((r) => [r.label, ...header.map((s) => {
          // Each value reads "centimeters / inches".
          const cm = /^\s*(\d+(?:\.\d+)?)\s*\/\s*\d/.exec(String(r.cells.find((c) => plain(c.key, 20) === s)?.value ?? ''))?.[1];
          return cm ? `${cm} cm` : '';
        })])];
        charts = [parseChart(grid, { unit: 'cm', kind: 'garment_flat', knownSizes: sizes, context: 'Garment measurements, centimeters', reliability: 'retailer_product' })];
      }
    }
    const material = text('saMaterialDetails').split('\n').map((l) => l.trim()).filter(Boolean).join(', ');
    const fit = text('saFitDetails').split('\n').map((l) => l.trim()).filter(Boolean);
    const title = linked?.name ?? '';
    return assemble({
      retailer: 'nn07', url, title, brand: 'NN.07', variants, fetchedAt, notes, composition: material, fitText: plain(fit.join('. '), 400),
      category: categoryFrom(`${title} ${type}`) ?? undefined, imageUrl: linked?.image ?? null, ...(linked?.image ? { images: [linked.image] } : {}),
    }, `${linked?.description ?? ''}. ${fit.join('. ')}. ${material}`, charts);
  },
};

export default nn07;
