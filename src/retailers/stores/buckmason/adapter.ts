import * as cheerio from 'cheerio';
import type { PageSource, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, sizesOf } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';
import { colourMatches } from '@/server/search/query';

/** Uses the Markdown copy the shop publishes for tools, and its public page data for the garment sheet. */
const buckMason: StoreAdapter = {
  id: 'buckmason', label: 'Buck Mason', matches: onHost('buckmason.com'),
  canonical: (url) => `https://www.buckmason.com${url.pathname.replace(/\.md$/, '').replace(/\/$/, '')}`,
  async read(net, url, { light, fresh }) {
    const page = await net.get(`${url}.md`, { fresh });
    const sources: PageSource[] = [{ url, text: page.text, kind: 'page' }];
    if (!light) {
      try {
        const data = await net.get(`https://www.buckmason.com/page-data${new URL(url).pathname}/page-data.json`, { fresh });
        sources.push({ url, text: data.text, kind: 'data' });
      } catch (error) {
        // The product is still useful without its measurement sheet.
        if (!(error instanceof FetchProblem)) throw error;
      }
    }
    return sources;
  },
  parse(sources, url, fetchedAt) {
    const md = sources.find((s) => s.kind === 'page')?.text ?? '';
    const front = (key: string) => new RegExp(`^${key}:\\s*"?([^"\\n]*)"?\\s*$`, 'm').exec(md.split(/^---$/m)[1] ?? '')?.[1]?.trim() ?? '';
    const section = (name: string) => new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(md)?.[1] ?? '';
    const fact = (key: string) => plain(new RegExp(`^- ${key}:\\s*(.+)$`, 'mi').exec(section('Key facts'))?.[1] ?? '');
    const price = /^\$(\d+(?:\.\d{2})?)/.exec(fact('Price'));
    const colour = titleCase(plain(front('color'), 80));
    const title = plain(front('title'));
    const variant = (c: string, size: string, availability: ParsedVariant['availability'], amount: number | null, note = ''): ParsedVariant => ({ colour: c, size, price: amount, currency: 'USD', availability, note, url });
    const amount = price ? Number(price[1]) : null;

    let variants: ParsedVariant[] = [...section('Sizes').matchAll(/^- ([^:\n]+):\s*(.+)$/gm)].map((m) => variant(colour, plain(m[1], 20), /^in stock/i.test(m[2]!) ? 'in_stock' : /sold out|out of stock/i.test(m[2]!) ? 'out_of_stock' : 'unknown', amount));
    if (!variants.length) {
      const sizes = fact('Sizes offered').split(',').map((s) => s.trim()).filter(Boolean);
      variants = colourways(md).flatMap((c) => (sizes.length ? sizes : ['']).map((s) => variant(titleCase(c.name.toLowerCase().replace(title.toLowerCase(), '').trim()), s, c.available ? 'unknown' : 'out_of_stock', c.price, c.available ? 'Open the color to see stock by size.' : '')));
    }

    const charts: ChartResult[] = [];
    const notes: string[] = [];
    const raw = sources.find((s) => s.kind === 'data')?.text;
    if (raw) {
      try {
        const data = JSON.parse(raw) as { path?: string; result?: { data?: { product?: { handle?: string; sizing?: Record<string, unknown>; product_line?: { sizing?: Record<string, unknown> } } } } };
        const product = data.result?.data?.product;
        const sizing = product?.sizing ?? product?.product_line?.sizing;
        if (product?.handle && !new URL(url).pathname.endsWith(`/${product.handle}`)) notes.push('The measurement sheet belonged to another product, so it was ignored.');
        else if (sizing) {
          for (const kind of ['garment', 'body'] as const) {
            const html = String(sizing[`sizing_table_${kind}`] ?? '');
            const $ = cheerio.load(html);
            if (!$('table').length) continue;
            charts.push(parseChart(rowsOf($, 'table'), { context: plain(sizing[`measurement_copy_${kind}`], 600) || `${kind} measurements`, knownSizes: sizesOf(variants), colour, reliability: 'retailer_product' }));
          }
        }
      } catch {
        notes.push('The measurement sheet could not be read.');
      }
    }
    const fit = plain(section('Fit'), 400);
    return assemble({
      retailer: 'buckmason', url, title, brand: 'Buck Mason', country: 'US', currency: 'USD', variants, fetchedAt, notes, composition: fact('Fabric'), fitText: fit,
      imageUrl: /^https:\/\/cdn\.shopify\.com\//.test(front('image')) ? front('image') : null,
    }, `${fact('Fit')}. ${fit}. ${fact('Fabric')}`, charts);
  },
  /** Three requests at most: the tee listing, then the colour pages of the two best product lines. Other lines are offered as links. */
  async discover(net, q) {
    const listing = await net.get('https://www.buckmason.com/mens/tops/tees.md');
    const lines = [...listing.text.matchAll(/^- \[([^\]]+)\]\((https:\/\/www\.buckmason\.com\/products\/[\w-]+)\) — (.*)$/gm)].map((m) => ({ name: plain(m[1]), url: m[2]!, about: plain(m[3], 400) }));
    const trim = q.fitWords.some((f) => /fitted|slim|athletic|tailored|muscle/.test(f));
    const wanted = lines
      .filter((l) => !(q.hem === 'straight' && /curved hem/i.test(l.name)) && !(q.hem === 'curved' && !/curved/i.test(l.name)) && !(trim && /boxy|relaxed|oversized/i.test(`${l.name} ${l.about}`)))
      .map((l, i) => ({ ...l, i, score: [...q.terms, ...q.composition].filter((t) => `${l.name} ${l.about}`.toLowerCase().includes(t.toLowerCase())).length }))
      .sort((a, b) => b.score - a.score || a.i - b.i).slice(0, 6);
    const out: { url: string; title: string }[] = [];
    for (const [i, line] of wanted.entries()) {
      if (i >= 2) { out.push({ url: line.url, title: line.name }); continue; }
      try {
        const colours = colourways((await net.get(`${line.url}.md`)).text).filter((c) => c.available);
        const pick = q.colours.length ? colours.filter((c) => q.colours.some((w) => colourMatches(w, c.name))) : colours.slice(0, 1);
        out.push(...pick.slice(0, 2).map((c) => ({ url: c.url, title: c.name })));
      } catch (error) {
        if (!(error instanceof FetchProblem) || error.code === 'rate_limited') throw error;
      }
    }
    return out.slice(0, 6);
  },
};
/** Colour pages listed on a product line page. */
export const colourways = (md: string): { name: string; url: string; price: number | null; available: boolean }[] =>
  [...md.matchAll(/^- \[([^\]]+)\]\((https:\/\/www\.buckmason\.com\/products\/[\w-]+)\) — \$(\d+(?:\.\d+)?), (available|sold out)/gm)].map((m) => ({ name: plain(m[1]), url: m[2]!, price: Number(m[3]), available: m[4] === 'available' }));

export default buckMason;
