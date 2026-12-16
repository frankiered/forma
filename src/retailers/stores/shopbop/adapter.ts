import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, visibleText } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';

interface Hydrated { colors?: { name?: string; inStock?: boolean; sizeSins?: string[] }[]; sizes?: { name?: string; sizeSins?: string[] }[] }

/** The page hands its own state to the browser as one JSON object. Read it as data and never run it. */
function hydration(html: string): Hydrated | null {
  const start = html.indexOf('__shopbop_sca_hydrate__=');
  if (start < 0) return null;
  const from = html.indexOf('{', start);
  let depth = 0, inString = false;
  for (let i = from; i < html.length; i++) {
    const c = html[i]!;
    if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return find(JSON.parse(html.slice(from, i + 1))); } catch { return null; }
    }
  }
  return null;
}
const find = (node: unknown): Hydrated | null => {
  if (typeof node !== 'object' || node === null) return null;
  const n = node as Record<string, unknown>;
  if (Array.isArray(n.colors) && Array.isArray(n.sizes)) return n as Hydrated;
  for (const v of Object.values(n)) { const hit = find(v); if (hit) return hit; }
  return null;
};

const shopbop: StoreAdapter = {
  id: 'shopbop', label: 'Shopbop', matches: onHost('shopbop.com'),
  canonical: (url) => `https://${url.host}${url.pathname}`,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url: page.url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const html = sources[0]?.text ?? '';
    const $ = cheerio.load(html);
    const linked = linkedProduct($, url);
    const state = hydration(html);
    const lines = visibleText($).split('\n');
    const afterLabel = (label: RegExp) => { const i = lines.findIndex((l) => label.test(l)); return i >= 0 ? plain(lines[i + 1] ?? '', 60) : ''; };
    const names = new Map((state?.sizes ?? []).flatMap((s) => (s.sizeSins ?? []).map((sin) => [sin, plain(s.name, 20)] as const)));
    const variants: ParsedVariant[] = (linked?.variants ?? []).flatMap((v) => {
      const colour = state?.colors?.find((c) => c.name?.toLowerCase() === v.colour.toLowerCase());
      const sizes = (colour?.sizeSins ?? []).map((sin) => names.get(sin)).filter((s): s is string => !!s);
      if (!colour || !sizes.length) return [v];
      const stock = colour.inStock === false ? 'out_of_stock' : 'unknown';
      return sizes.map((size) => ({ ...v, size, availability: stock, note: stock === 'unknown' ? 'The shop lists stock by color, not by size.' : '' }));
    });
    const table = $('table[data-testid="brand-measurement-table"]').first();
    const brand = linked?.brand ?? '';
    const charts = table.length ? [parseChart(rowsOf($, table[0]!), { context: `${brand} size guide`, knownSizes: [...names.values()], reliability: 'retailer_generic' })] : [];
    const text = lines.join('\n');
    const shell = lines.find((l) => /^Shell:\s*\d/i.test(l))?.replace(/^Shell:\s*/i, '');
    return assemble({
      retailer: 'shopbop', url, title: linked?.name ?? '', brand, variants, fetchedAt, imageUrl: linked?.image ?? null, fitText: linked?.description.slice(0, 400) ?? '',
      reference: /\/vp\/v=1\/(\d+)\.htm/.exec(url)?.[1] ?? '', styleCode: afterLabel(/^Style #$/) || undefined, composition: shell,
    }, text, charts);
  },
};

export default shopbop;
