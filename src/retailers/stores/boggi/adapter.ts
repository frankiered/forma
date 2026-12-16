import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type { Candidate, PageSource, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { plain, titleCase } from '@/server/import/facts';
import type { Availability, ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';
import { colourMatches } from '@/server/search/query';

const host = onHost('boggi.com');
const stock = (v: string | undefined): Availability => (/InStock/i.test(v ?? '') ? 'in_stock' : /OutOfStock|SoldOut/i.test(v ?? '') ? 'out_of_stock' : 'unknown');

/** "Cotton 100%" becomes "100% cotton". Anything that does not fit that pattern is kept as written. */
function compositionOf(raw: string): string {
  const parts = [...raw.matchAll(/([A-Za-z][A-Za-z -]*?)\s+(\d{1,3}(?:[.,]\d)?)\s?%/g)];
  return parts.length && parts.map((m) => m[0]).join(' ').replace(/\s+/g, ' ') === raw.replace(/\s+/g, ' ').trim()
    ? parts.map((m) => `${m[2]!.replace(',', '.')}% ${m[1]!.trim().toLowerCase()}`).join(', ') : raw;
}

/** The garment table of the shop's size chart page. Each column of the page is one size. */
function chartRows($: CheerioAPI, sleeve: string): { rows: string[][]; unit: boolean } | null {
  for (const table of $('.sizecharttable').toArray()) {
    const labels = $(table).find('ul.list-labels li').toArray().map((li) => plain($(li).text(), 80));
    if (!labels.some((l) => /length|chest|shoulder/i.test(l))) continue;
    const cols = $(table).find('.col_values .col').toArray().map((c) => $(c).find('li').toArray().map((li) => plain($(li).text(), 20).replace(/(\d),(\d)/g, '$1.$2')));
    // The chart covers both cuts of the tee. Only the row for this product's sleeve is its own.
    const own = (l: string) => !(/^long sleeve/i.test(l) && !/long/i.test(sleeve)) && !(/^short sleeve/i.test(l) && !/short/i.test(sleeve));
    const rows = [['', ...cols.map((c) => c[0] ?? '')], ...labels.flatMap((l, i) => (own(l) ? [[l, ...cols.map((c) => c[i + 1] ?? '')]] : []))];
    return { rows, unit: /unit\.?\s*cm/i.test($(table).text()) };
  }
  return null;
}

const boggi: StoreAdapter = {
  id: 'boggi', label: 'Boggi Milano', matches: host,
  canonical: (url) => withoutQuery(url),
  async read(net, url, { light, fresh }) {
    const page = await net.get(url, { fresh });
    const sources: PageSource[] = [{ url, text: page.text, kind: 'page' }];
    const href = cheerio.load(page.text)('a.size-chart').first().attr('href');
    if (!light && href) {
      try {
        const chart = new URL(href, url);
        // The size chart is a page of the shop itself. Nothing else is followed.
        if (host(chart) && chart.protocol === 'https:') sources.push({ url: chart.href, text: (await net.get(chart.href, { fresh })).text, kind: 'panel' });
      } catch (error) {
        // The product is still useful without its size chart.
        if (!(error instanceof FetchProblem) || error.code === 'rate_limited') throw error;
      }
    }
    return sources;
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    const title = plain($('h1.product-name').first().text());
    const colour = titleCase(plain($('#swatches-color li.selected a').first().attr('aria-label'), 80));
    const variants: ParsedVariant[] = $('#swatches-size li').toArray().slice(0, 40).map((li) => {
      const price = Number($(li).find('meta[itemprop="price"]').attr('content'));
      return {
        colour, size: plain($(li).find('a').first().attr('data-attr-value') ?? $(li).find('a').first().text(), 20),
        price: Number.isFinite(price) && price > 0 ? price : null, currency: plain($(li).find('meta[itemprop="priceCurrency"]').attr('content'), 3).toUpperCase(),
        availability: stock($(li).find('meta[itemprop="availability"]').attr('content')), note: '', url,
      };
    }).filter((v) => v.size);
    const attribute = (label: RegExp) => plain($('.attributeWrapper').toArray().map((el) => ({ l: $(el).find('.attributeLabel').text(), v: $(el).find('.attributeValue').text() })).find((a) => label.test(plain(a.l)))?.v ?? '', 200);
    const sleeve = attribute(/^sleeve/i);
    const composition = compositionOf(attribute(/composition/i));
    const description = plain($('meta[itemprop="description"]').first().attr('content'), 600);
    const fit = plain($('.product-modelwear-info li, .content li').first().text(), 200);
    const image = $('meta[property="og:image"]').attr('content') ?? '';

    const charts: ChartResult[] = [];
    const panel = sources.find((s) => s.kind === 'panel');
    const grid = panel ? chartRows(cheerio.load(panel.text), sleeve) : null;
    if (grid) {
      charts.push(parseChart(grid.rows, {
        kind: 'garment_flat', ...(grid.unit ? { unit: 'cm' as const } : {}), knownSizes: variants.map((v) => v.size), context: 'Garment measurements for this type of tee, from the size chart page.', reliability: 'retailer_generic',
      }));
    }
    return assemble({
      retailer: 'boggi', url, title, brand: 'Boggi Milano', variants, fetchedAt, composition: composition || undefined,
      fitText: [description, fit].filter(Boolean).join(' ').slice(0, 400), images: /^https:\/\//.test(image) ? [image] : [], imageUrl: /^https:\/\//.test(image) ? image : null,
    }, `${description}. ${composition}. ${sleeve ? `${sleeve} sleeve.` : ''}`, charts);
  },
  /** One request: the tee listing. Links to colour pages, short sleeves unless long sleeves were asked for. */
  async discover(net, q) {
    const page = await net.get('https://www.boggi.com/en_US/clothing/t-shirts/');
    const $ = cheerio.load(page.text);
    const wantsLong = q.terms.some((t) => /long/i.test(t));
    const out: Candidate[] = [];
    for (const tile of $('.product-tile').toArray()) {
      let info: { item_id?: string; item_name?: string; item_category3?: string; item_color?: string } = {};
      try {
        info = JSON.parse($(tile).attr('data-analytics') ?? '{}') as typeof info;
      } catch { continue; }
      const slug = /\/en_US\/([\w%-]+)-[A-Z]{2}\w{6,}\.html/.exec($(tile).find('a.product-image-render').attr('href') ?? '')?.[1];
      if (!slug || !info.item_id || !/^[\w]+$/.test(info.item_id) || !/t-?shirt/i.test(info.item_category3 ?? info.item_name ?? '')) continue;
      if (!wantsLong && /long/i.test(info.item_category3 ?? '')) continue;
      if (q.colours.length && !q.colours.some((c) => colourMatches(c, info.item_color ?? ''))) continue;
      const link = `https://www.boggi.com/en_US/${slug}-${info.item_id}.html`;
      if (!out.some((c) => c.url === link)) out.push({ url: link, title: plain(`${info.item_name} - ${info.item_color}`, 120) });
    }
    return out.slice(0, 12);
  },
};

export default boggi;
