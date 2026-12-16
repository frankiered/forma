import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, sizesOf } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { FetchProblem } from '@/server/net/problem';

const isProductPath = (path: string) => /^\/product\/[^/]+-M[\w%]+\.html$/i.test(path);

/** The guide covers the whole brand and gives body ranges. Only its first inch table is read: the later ones are for suits and trousers. */
const guide = ($: cheerio.CheerioAPI, knownSizes: string[]) => {
  const table = $('#tab-size-in table').first();
  if (!table.length) return [];
  return [parseChart(rowsOf($, table), { unit: 'in', kind: 'body', knownSizes, reliability: 'retailer_generic', context: "Men's size guide, body measurements in inches" })];
};

/** Reads the schema.org data and the size guide that sit in the product page itself. */
const vince: StoreAdapter = {
  id: 'vince', label: 'Vince', matches: onHost('vince.com'),
  canonical: (url) => `https://${url.host}${url.pathname}`,
  async read(net, url, { fresh }) {
    if (!isProductPath(new URL(url).pathname)) throw new FetchProblem('not_found', 'That link is not a product page. Open the product itself.');
    const page = await net.get(url, { fresh });
    return [{ url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    return assemble({
      retailer: 'vince', url, title: linked?.name ?? '', brand: 'Vince', country: 'US', currency: 'USD', composition: linked?.composition || undefined,
      variants, fetchedAt, imageUrl: linked?.image ?? null, fitText: plain(linked?.description, 400),
    }, linked?.description ?? '', guide($, sizesOf(variants)));
  },
  /** One request: the men's T-shirts and polos listing. Links only. */
  async discover(net, q) {
    const page = await net.get('https://www.vince.com/men-t-shirts-polos/');
    const $ = cheerio.load(page.text);
    const seen = new Map<string, string>();
    $('a[href^="/product/"]').each((_, a) => {
      const href = $(a).attr('href') ?? '';
      const title = plain($(a).text(), 120);
      if (isProductPath(href) && /\b(tee|t-shirt)\b/i.test(title) && !seen.has(href)) seen.set(href, title);
    });
    const score = (t: string) => [...q.terms, ...q.composition].filter((w) => t.toLowerCase().includes(w.toLowerCase())).length;
    return [...seen].map(([href, title], i) => ({ url: `https://www.vince.com${href}`, title, i, score: score(title) }))
      .sort((a, b) => b.score - a.score || a.i - b.i).slice(0, 12).map(({ url, title }) => ({ url, title }));
  },
};
export default vince;

