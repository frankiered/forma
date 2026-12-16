import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { assemble } from '@/retailers/shared';
import { categoryFrom, plain } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';

const host = 'bananarepublic.gap.com';
const home = `https://${host}`;
const productUrl = (pid: string) => `${home}/browse/product.do?pid=${pid}`;

interface Sku { description?: string; size_dimension1?: string; size_dimension2?: string | null; inventory_status?: { status?: string }; isInstock?: boolean; isOutOfStock?: boolean; price?: { effective_price?: number; currency?: string } }
interface Choice { style_id?: string; description?: string; skus?: Sku[] }
interface Linked { '@type'?: string; name?: string; description?: string; brand?: { name?: string }; offers?: { image?: string }[] }

/** The framework streams the page's data as string chunks. Join them and read the JSON objects after a key. */
function streamed($: cheerio.CheerioAPI): string {
  return $('script').toArray().map((s) => {
    const m = /^\s*self\.__next_f\.push\(([\s\S]*)\)\s*;?\s*$/.exec($(s).text());
    try {
      const chunk = m ? (JSON.parse(m[1]!) as unknown[]) : [];
      return chunk[0] === 1 && typeof chunk[1] === 'string' ? chunk[1] : '';
    } catch { return ''; }
  }).join('');
}

function objectsAfter(text: string, key: string): Record<string, Choice>[] {
  const found: Record<string, Choice>[] = [];
  for (let at = text.indexOf(key); at >= 0; at = text.indexOf(key, at + key.length)) {
    const start = at + key.length;
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i]!;
      if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; } else if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { found.push(JSON.parse(text.slice(start, i + 1)) as Record<string, Choice>); } catch { /* not this object */ }
        break;
      }
    }
  }
  return found;
}

const stock = (s: Sku): ParsedVariant['availability'] =>
  s.inventory_status?.status === 'IN_STOCK' || s.isInstock === true ? 'in_stock' : s.inventory_status?.status === 'OUT_OF_STOCK' || s.isOutOfStock === true ? 'out_of_stock' : 'unknown';

const banana: StoreAdapter = {
  id: 'bananarepublic', label: 'Banana Republic',
  // Other gap.com subdomains are other shops with their own stock.
  matches: (url) => url.hostname === host,
  canonical(url) {
    const pid = url.searchParams.get('pid');
    return pid ? productUrl(pid) : `${home}${url.pathname}`;
  },
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    let linked: Linked = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const data = JSON.parse($(el).text()) as Linked;
        if (data['@type'] === 'Product') linked = data;
      } catch { /* not valid JSON, so not evidence */ }
    });
    const text = streamed($);
    const pid = new URL(url).searchParams.get('pid') ?? '';
    const style = pid.slice(0, -3);
    const sets = objectsAfter(text, '"customer_choices":');
    const merged = Object.assign({}, ...sets.map((set) => Object.fromEntries(Object.entries(set).filter(([, c]) => c.style_id === style))));
    const names = new Map(sets.flatMap((s) => Object.entries(s)).filter(([, c]) => c.style_id === style && c.description && !c.skus).map(([id, c]) => [id, plain(c.description, 80)]));
    const choices = Object.entries(merged as Record<string, Choice>).filter(([, c]) => c.skus);
    const variants: ParsedVariant[] = choices.flatMap(([id, c]) => (c.skus ?? []).map((s): ParsedVariant => ({
      colour: names.get(id) ?? '', size: plain(s.size_dimension1 ?? s.description, 20), price: typeof s.price?.effective_price === 'number' ? s.price.effective_price : null, currency: plain(s.price?.currency, 3) || 'USD',
      availability: stock(s), note: '', url: productUrl(id), ...(s.size_dimension2 ? { length: plain(s.size_dimension2, 20) } : {}),
    }))).slice(0, 400);
    const title = plain(linked.name);
    const description = cheerio.load(linked.description ?? '').text();
    // Each style's own details sit between its style id and its closing universal id.
    const lo = text.indexOf(`"style_id":"${style}"`);
    const hi = text.indexOf(`"universal_style_id":"000${style}"`);
    const own = style && lo >= 0 && hi > lo ? text.slice(lo, hi) : '';
    const bullets = /"name":"Fabric","label":"Fabric & care","description":(?:null|"[^"]*"),"bullets":\[([^\]]*)\]/.exec(own)?.[1]?.replace(/"/g, '') ?? '';
    const image = plain(linked.offers?.[0]?.image, 500);
    const notes = title ? ['The shop draws its size chart with a script, so no size chart was read. Paste one here to use it.'] : [];
    return assemble({
      retailer: 'bananarepublic', url: pid ? productUrl(pid) : url, title, brand: 'Banana Republic', country: 'US', currency: 'USD', variants, fetchedAt, notes,
      category: categoryFrom(title) ?? undefined, images: image.startsWith('https://') ? [image] : [], imageUrl: image.startsWith('https://') ? image : null, fitText: plain(/Standard Fit:[^.]*\./i.exec(description)?.[0], 200),
    }, `${bullets}. ${description}`, []);
  },
  /** One listing request. Product links only, one per style. */
  async discover(net) {
    const page = await net.get(`${home}/browse/men/t-shirts?cid=80117`);
    const found = new Map<string, Candidate>();
    for (const [, pid] of page.text.matchAll(/\/browse\/product\.do\?pid=(\d{9,10})/g)) {
      const style = pid!.slice(0, -3);
      if (!found.has(style)) found.set(style, { url: productUrl(pid!), title: `Banana Republic style ${style}` });
    }
    return [...found.values()].slice(0, 24);
  },
};
export default banana;
