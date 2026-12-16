import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, visibleText } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { colourMatches } from '@/server/search/query';

const SITEMAP = 'https://www.zegna.com/us-en.sitemap-products.xml';

/** The size guide holds the same table twice, inches then centimeters. Which is which is only in the page's own toggle binding. */
/** The page wraps the table rows in <template> tags, which the parser sets aside. Taking the tags out leaves the rows. */
function bodyChart(html: string): ChartResult[] {
  const $ = cheerio.load(html.replace(/<\/?template\b[^>]*>/gi, ''));
  const guide = $('.sizeGuide__content').toArray().map((box) => ({ unit: /sizeconversion\s*===\s*'cm-/.test($(box).attr(':class') ?? '') ? ('cm' as const) : /sizeconversion\s*===\s*'in-/.test($(box).attr(':class') ?? '') ? ('in' as const) : undefined, rows: rowsOf($, $(box).find('table').first()[0]!) }));
  const chosen = guide.find((g) => g.unit === 'cm') ?? guide.find((g) => g.unit === 'in');
  if (!chosen) return [];
  const sizes = chosen.rows.map((r) => r[0] ?? '').filter((s) => /^\d+$/.test(s));
  // A general conversion table for the whole range, so it is never this garment's own measurement.
  return [parseChart(chosen.rows, { unit: chosen.unit, kind: 'body', knownSizes: sizes, reliability: 'retailer_generic' })];
}

const zegna: StoreAdapter = {
  id: 'zegna', label: 'Zegna', matches: onHost('zegna.com'),
  canonical: (url) => `https://${url.host}${url.pathname}`,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const meta = (name: string) => plain($(`meta[name="${name}"]`).first().attr('content'), 200);
    const title = linked?.name || plain($('h1').first().text());
    // The shop draws its size list with a script, so the page as fetched has colour, price and image but no per-size stock.
    const variants = linked?.variants.length ? linked.variants : [];
    const notes = ['The shop fills in its size list and stock with a script, so sizes and stock are not on the page as read. Pick the size at the shop.'];
    if (variants.length && variants.every((v) => v.price === null)) notes.push('The page shows no price.');
    const text = [linked?.description, visibleText($).slice(0, 4000)].filter(Boolean).join('\n');
    return assemble({
      retailer: 'zegna', url, title, brand: linked?.brand || meta('brand') || 'Zegna', reference: meta('productCode'), composition: linked?.composition, imageUrl: linked?.image ?? null, variants, notes, fetchedAt, fitText: linked?.description ?? '',
    }, text, bodyChart(sources[0]?.text ?? ''));
  },
  async discover(net, query) {
    const xml = (await net.get(SITEMAP)).text;
    const wants = query.colours;
    const out: Candidate[] = [];
    for (const [, url] of xml.matchAll(/<loc>(https:\/\/www\.zegna\.com\/us-en\/[^<]*\/product\.[^<]+)<\/loc>/g)) {
      const slug = /product\.([^/]+)\.\d+\/?$/.exec(url!)?.[1] ?? '';
      if (query.category === 'tshirt' && !/t-shirt/.test(slug)) continue;
      if (wants.length && !wants.some((c) => colourMatches(c, slug.replace(/-/g, ' ')))) continue;
      if (query.terms.some((t) => !slug.includes(t.toLowerCase()))) continue;
      out.push({ url: url!, title: slug.replace(/-/g, ' ') });
      if (out.length >= 20) break;
    }
    return out;
  },
};

export default zegna;
