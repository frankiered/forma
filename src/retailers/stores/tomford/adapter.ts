import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/** The shop wraps its Product in a WebPage block as `mainEntity`, which the generic reader does not open. */
function productNode($: cheerio.CheerioAPI): Node | null {
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      for (const top of list(JSON.parse($(el).text()))) {
        const inner = isNode(top) && isNode(top.mainEntity) ? top.mainEntity : top;
        if (isNode(inner) && list(inner['@type']).includes('Product')) return inner;
      }
    } catch { /* not valid JSON, so not evidence */ }
  }
  return null;
}

const LISTING = 'https://www.tomfordfashion.com/en-us/men/ready-to-wear/polos-t-shirts/';

const tomford: StoreAdapter = {
  id: 'tomford', label: 'Tom Ford', matches: onHost('tomfordfashion.com'), canonical: withoutQuery,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const product = productNode($);
    const offer = list(product?.offers).find(isNode);
    const price = typeof offer?.price === 'string' && /^\d+(\.\d{1,2})?$/.test(offer.price) ? Number(offer.price) : null;
    const currency = plain(offer?.priceCurrency, 3).toUpperCase();
    const stock = /outofstock/i.test(String(offer?.availability)) ? 'out_of_stock' : 'unknown';
    const colour = titleCase(plain($('[data-attr="color"] .js-variant-color').first().text(), 40));
    const description = cheerio.load(`<div>${String(product?.description ?? '')}</div>`)('p,div').toArray().map((e) => cheerio.load(e).text().trim()).filter(Boolean);
    const text = [...new Set(description)].join('\n');
    // One entry per size. The shop marks a size it cannot sell with `disabled` and the words Out of Stock.
    const sizes = $('[data-attr="size"] li.size-attr-item').toArray().map((li) => ({ size: plain($(li).find('.size-value').attr('data-attr-value'), 20), gone: $(li).is('.disabled, [disabled]') || /out of stock/i.test($(li).text()) }));
    const variant = (size: string, availability: ParsedVariant['availability']): ParsedVariant => ({ colour, size, price, currency, availability, note: '', url });
    const variants = sizes.length ? sizes.filter((s) => s.size).map((s) => variant(s.size, s.gone ? 'out_of_stock' : 'in_stock')) : product ? [variant('', stock)] : [];
    const images = list(product?.image).map((i) => plain(i, 1000)).filter((i) => /^https:\/\//.test(i));
    const crumbs = list($('script[type="application/ld+json"]').toArray().flatMap((el) => { try { return list(JSON.parse($(el).text())); } catch { return []; } }).find((n) => isNode(n) && n.breadcrumb)).filter(isNode);
    const trail = crumbs.flatMap((c) => list(isNode(c.breadcrumb) ? c.breadcrumb.itemListElement : [])).flat().filter(isNode).map((i) => plain(i.name, 60));
    const notes = price === null && variants.length ? ['The page shows no price.'] : [];
    return {
      ...assemble({
        retailer: 'tomford', url, title: plain(product?.name) || plain($('h1').first().text()), brand: 'Tom Ford', category: categoryFrom(`${plain(product?.name)} ${trail.at(-1) ?? ''}`) ?? undefined, reference: plain(product?.sku, 60), imageUrl: images[0] ?? null, variants, notes, fetchedAt, fitText: '',
      }, text, []),
      images,
    };
  },
  async discover(net, query) {
    if (query.category !== 'tshirt') return [];
    const page = await net.get(LISTING);
    const $ = cheerio.load(page.text);
    const seen = new Set<string>();
    const out: Candidate[] = [];
    for (const a of $('a[href]').toArray()) {
      const m = /^\/en-us\/([a-z0-9-]+)\/[A-Z0-9-]+\.html(?:\?.*)?$/.exec($(a).attr('href') ?? '');
      if (!m) continue;
      const url = `https://www.tomfordfashion.com${$(a).attr('href')!.split('?')[0]}`;
      if (seen.has(url)) continue;
      seen.add(url);
      out.push({ url, title: m[1]!.replace(/-/g, ' ') });
    }
    return out.slice(0, 24);
  },
};

export default tomford;
