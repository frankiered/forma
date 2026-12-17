import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, PageSource, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { NOT_A_GARMENT, categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { Availability, ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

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

const SHOP = 'https://www.boggi.com/en_US';
/** Listing pages of each garment and the tile to start from. The shop hands out twelve tiles at a time, whatever number is asked for. */
const SECTIONS: Partial<Record<CategoryId, [section: string, start: number][]>> = {
  tshirt: [['t-shirts', 0], ['t-shirts', 12], ['t-shirts', 24]],
  polo: [['polo-shirts', 0], ['polo-shirts', 12], ['polo-shirts', 24]],
  shirt: [['casual-shirts', 0], ['dress-shirts', 0], ['overshirts', 0]],
  knitwear: [['knitwear', 0], ['knitwear', 12], ['sweatshirts-and-joggers', 0]],
  jacket: [['outerwear', 0], ['blazers', 0], ['coats', 0]],
  trousers: [['trousers', 0], ['trousers', 12], ['sweatshirts-and-joggers', 0]],
  jeans: [['jeans', 0], ['jeans', 12]],
  shorts: [['bermuda', 0], ['swim-shorts', 0]],
};

/** One color on a tile: the piece itself and, through its swatches, its other colors. Each has its own page. */
interface Swatch { id: string; code: string; image: string; price: number | null }
interface Tile { id: string; name: string; sort: string; colour: string; slug: string; swatches: Swatch[] }

function tilesOf(html: string): Tile[] {
  const $ = cheerio.load(html);
  return $('.product-tile').toArray().flatMap((el): Tile[] => {
    let info: Record<string, unknown> = {};
    try {
      info = JSON.parse($(el).attr('data-analytics') ?? '{}') as typeof info;
    } catch { return []; }
    const image = $(el).find('a.product-image-render');
    const slug = /\/en_US\/([^/?#]+)-[A-Z]{2}\w{6,}\.html/.exec(image.attr('href') ?? '')?.[1];
    const [id, name] = [plain(info.item_id, 40), plain(info.item_name)];
    if (!slug || !name || !/^\w+$/.test(id)) return [];
    // Prices stand beside the tile for each color, in the currency of the storefront. Only dollars are taken.
    const prices = new Map($(el).find('.js-variation-pricing').toArray().map((p) => [$(p).attr('data-pid'), Number(/^\$\s?([\d,]+(?:\.\d{1,2})?)$/.exec(plain($(p).find('.product-sales-price').first().text(), 30))?.[1]?.replace(/,/g, ''))]));
    const priceOf = (pid: string) => { const n = prices.get(pid); return n && Number.isFinite(n) ? n : null; };
    const swatches = $(el).find('a.swatch[data-pid]').toArray().flatMap((a): Swatch[] => {
      const pid = $(a).attr('data-pid') ?? '';
      let src = '';
      try {
        src = (JSON.parse($(a).find('img').attr('data-thumb') ?? '{}') as { src?: string }).src ?? '';
      } catch { /* no picture */ }
      return /^\w+$/.test(pid) && pid !== id ? [{ id: pid, code: codeIn($(a).attr('href')), image: src, price: priceOf(pid) }] : [];
    });
    return [{
      id, name, slug, colour: plain(info.item_color, 80), sort: `${plain(info.item_category2, 60)} ${plain(info.item_category3, 60)}`.trim(),
      swatches: [{ id, code: codeIn(image.attr('href')), image: image.find('img').first().attr('src') ?? '', price: priceOf(id) }, ...swatches],
    }];
  });
}
const codeIn = (href = '') => /[?&]dwvar_\w+_color=([\w-]+)/.exec(href)?.[1] ?? '';

function piecesOf(tiles: Tile[], wanted: CategoryId): ListedPiece[] {
  // A tile names its own color. Swatches only carry the shop's color code, which other tiles of the same lists put a name to.
  const named = new Map(tiles.flatMap((t) => (t.swatches[0]!.code && t.colour ? [[t.swatches[0]!.code, t.colour] as const] : [])));
  const own = new Map(tiles.map((t) => [t.id, t.colour]));
  const found = new Map<string, ListedPiece>();
  for (const t of tiles) {
    const kind = categoryFrom(t.name) ?? categoryFrom(t.sort);
    if (kind ? kind !== wanted : NOT_A_GARMENT.test(`${t.name} ${t.sort}`)) continue;
    for (const s of t.swatches) {
      const url = boggi.canonical(new URL(`${SHOP}/${t.slug}-${s.id}.html`));
      if (found.has(url)) continue;
      found.set(url, {
        url, title: t.name, brand: 'Boggi Milano', category: wanted, imageUrl: /^https:\/\//.test(s.image) ? s.image : null, currency: 'USD', text: t.sort,
        variants: [{ colour: titleCase(own.get(s.id) || named.get(s.code) || ''), size: '', price: s.price, availability: 'unknown' }],
      });
    }
  }
  return [...found.values()].slice(0, 150);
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
        category: categoryFrom(title) ?? undefined, kind: 'garment_flat', ...(grid.unit ? { unit: 'cm' as const } : {}), knownSizes: variants.map((v) => v.size), context: 'Garment measurements for this type of tee, from the size chart page.', reliability: 'retailer_generic',
      }));
    }
    return assemble({
      retailer: 'boggi', url, title, brand: 'Boggi Milano', variants, fetchedAt, composition: composition || undefined,
      fitText: [description, fit].filter(Boolean).join(' ').slice(0, 400), images: /^https:\/\//.test(image) ? [image] : [], imageUrl: /^https:\/\//.test(image) ? image : null,
    }, `${description}. ${composition}. ${sleeve ? `${sleeve} sleeve.` : ''}`, charts);
  },
  lists: {
    categories: Object.keys(SECTIONS) as CategoryId[],
    async read(net, category) {
      const tiles: Tile[] = [];
      let problem: unknown;
      let answered = false;
      for (const [section, start] of SECTIONS[category] ?? []) {
        try {
          const { text } = await net.get(`${SHOP}/clothing/${section}/?start=${start}&sz=12&format=page-element`);
          answered = true;
          tiles.push(...tilesOf(text));
        } catch (error) {
          problem ??= error;
          // A section that is gone for the season does not cost the others. After any other answer the shop is asked nothing more.
          if (!(error instanceof FetchProblem) || error.code !== 'not_found') break;
        }
      }
      if (problem && !answered) throw problem;
      return piecesOf(tiles, category);
    },
  },
};

export default boggi;
