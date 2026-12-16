import * as cheerio from 'cheerio';
import type { PageSource, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, sizesOf } from '@/retailers/shared';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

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
};
/** Colour pages listed on a product line page. */
export const colourways = (md: string): { name: string; url: string; price: number | null; available: boolean }[] =>
  [...md.matchAll(/^- \[([^\]]+)\]\((https:\/\/www\.buckmason\.com\/products\/[\w-]+)\) — \$(\d+(?:\.\d+)?), (available|sold out)/gm)].map((m) => ({ name: plain(m[1]), url: m[2]!, price: Number(m[3]), available: m[4] === 'available' }));

export default buckMason;
