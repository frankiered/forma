import type { CheerioAPI } from 'cheerio';
import type { Reliability } from '@/engine/types';
import { parseChart, type ChartResult } from '@/server/import/chart';
import { COMPOSITION, HEMS, UNUSUAL_CUT, categoryFrom, compositionFrom, countryFrom, cutFrom, excerptOf, hemFrom, plain } from '@/server/import/facts';
import type { ParsedEvidence, ParsedProduct, ParsedVariant } from '@/server/import/types';

export const onHost = (host: string) => (url: URL) => url.hostname === host || url.hostname.endsWith(`.${host}`);
export const withoutQuery = (url: URL) => `https://${url.host}${url.pathname.replace(/\/$/, '') || '/'}`;
export const sizesOf = (variants: ParsedVariant[]) => [...new Set(variants.map((v) => v.size).filter(Boolean))];

/** Fills in what every shop has in common, with the sentence each fact came from. */
export function assemble(base: Pick<ParsedProduct, 'retailer' | 'url' | 'title' | 'brand' | 'fetchedAt' | 'variants'> & Partial<ParsedProduct>, text: string, charts: ChartResult[], source: Reliability = 'retailer_product'): ParsedProduct {
  const composition = base.composition || compositionFrom(text);
  const category = base.category ?? categoryFrom(base.title);
  // A jacket's side vents and the hem of a trouser leg are not the hem of a tee.
  const hemType = base.hemType ?? (['jacket', 'trousers', 'jeans', 'shorts'].includes(category ?? '') ? 'unknown' : hemFrom(text));
  const cut = base.cut ?? cutFrom(`${base.title}. ${text}`);
  const evidence: ParsedEvidence[] = [...(base.evidence ?? [])];
  const add = (field: string, value: string, excerpt: string) => {
    if (value && !evidence.some((e) => e.field === field)) evidence.push({ field, value, excerpt: excerpt || value, reliability: source });
  };
  add('title', base.title, base.title);
  add('composition', composition, excerptOf(text, COMPOSITION) || composition);
  if (hemType !== 'unknown') add('hemType', hemType, excerptOf(text, HEMS.find(([h]) => h === hemType)![1]));
  if (cut === 'unusual') add('cut', cut, excerptOf(`${base.title}. ${text}`, UNUSUAL_CUT));
  const priced = base.variants.find((v) => v.price !== null);
  if (priced) add('price', `${priced.price} ${priced.currency}`, `Listed price ${priced.price} ${priced.currency}`);
  const notes = [...(base.notes ?? [])];
  const asked = new Set(charts.flatMap((c) => c.questions));
  if (asked.has('unit')) notes.push('The page has a size chart that does not say inches or centimeters, so it was not used. Paste it here and pick the unit.');
  if (asked.has('kind')) notes.push('The page has a size chart that does not say whether it measures the body or the tee, so it was not used. Paste it here and choose.');
  if (!category) notes.push('The type of garment was not clear, so it was filed as a tee. Change it if that is wrong.');
  return {
    reference: '', country: countryFrom(base.url), currency: priced?.currency ?? '', fitText: '', imageUrl: null, bodyRanges: [], rejected: [], ...base,
    composition, hemType, cut, category: category ?? 'tshirt', evidence, notes,
    measurements: charts.flatMap((c) => c.measurements),
    ...(charts.length ? { bodyRanges: charts.flatMap((c) => c.bodyRanges), rejected: charts.flatMap((c) => c.rejected) } : {}),
  };
}

export const rowsOf = ($: CheerioAPI, table: Parameters<CheerioAPI>[0]): string[][] =>
  $(table as never).find('tr').toArray().map((tr) => $(tr).find('th,td').toArray().map((c) => $(c).text().replace(/\s+/g, ' ').trim()));

type PageNode = ReturnType<ReturnType<CheerioAPI['root']>['contents']>[number];
const UNSEEN = new Set(['script', 'style', 'noscript', 'svg', 'template']);
/** Visible words in reading order, one text node per line. It walks the page that is already in memory, because some are several megabytes. */
export function visibleText($: CheerioAPI): string {
  const lines: string[] = [];
  const open = $('body').toArray() as PageNode[];
  while (open.length) {
    const node = open.pop()!;
    if (node.type === 'text') {
      const words = node.data.trim();
      if (words) lines.push(words);
    } else if ('children' in node && !('name' in node && UNSEEN.has(node.name))) for (let i = node.children.length - 1; i >= 0; i--) open.push(node.children[i]!);
  }
  return lines.join('\n');
}

/** Reads every size table on a page, as one of the garment that the title names. A chart that says it covers a whole range never counts as this product's own. */
export function tableCharts($: CheerioAPI, knownSizes: string[], title: string): ChartResult[] {
  const category = categoryFrom(title) ?? undefined;
  return $('table').toArray().slice(0, 12).map((table) => {
    const before: string[] = [$(table).find('caption').text()];
    for (let el = $(table).prev(); el.length && before.length < 4 && !el.is('table'); el = el.prev()) before.push(el.text());
    if (before.length === 1) before.push($(table).parent().prevAll('h1,h2,h3,h4,p').first().text());
    const context = plain(before.join('. '), 600);
    const wide = /size guide|size chart|how our|all (our )?(t-?shirts|tees|tops|styles)/i.test(context) && !/this (product|item|garment|tee)/i.test(context);
    return parseChart(rowsOf($, table), { category, context, knownSizes, reliability: wide ? 'retailer_generic' : 'retailer_product' });
  });
}
