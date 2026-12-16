import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, visibleText } from '@/retailers/shared';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { Availability, ParsedVariant } from '@/server/import/types';

const home = 'https://www.cutsclothing.com';
const handleOf = (url: URL) => /\/products\/([^/?#]+)/.exec(url.pathname)?.[1];
const SIZE = /-(XXS|XS|S|M|L|XL|XXL|XXXL|3XL|4XL)$/i;
const stock = (v: unknown): Availability => {
  const s = String(v ?? '').replace(/^.*\//, '');
  return s === 'InStock' ? 'in_stock' : s === 'OutOfStock' ? 'out_of_stock' : 'unknown';
};

interface Offer { availability?: string; price?: number | string; priceCurrency?: string; sku?: string; url?: string }
interface Product { '@type'?: string; name?: string; brand?: { name?: string }; image?: string[]; offers?: Offer[] }

/** The shop runs its own storefront with no public product file, so the page's schema.org data is the source. */
const cuts: StoreAdapter = {
  id: 'cuts', label: 'Cuts', matches: onHost('cutsclothing.com'),
  canonical(url) {
    const handle = handleOf(url);
    return handle ? `${home}/products/${handle}` : `${home}${url.pathname}`;
  },
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources.find((s) => s.kind === 'page')?.text ?? '');
    let product: Product = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const data = JSON.parse($(el).text()) as Product;
        if (data['@type'] === 'Product') product = data;
      } catch { /* not valid JSON, so not evidence */ }
    });
    const title = plain(product.name);
    const [name = '', tail = ''] = title.split(/\s*\|\s*/);
    const colour = titleCase(plain(tail.replace(/\s+(signature|classic|relaxed|slim|straight|athletic)[- ]fit\b.*$/i, '').replace(/\s+pyca\b.*$/i, ''), 80));
    const pack = /\b\d+[- ]?pack\b/i.test(title);
    const variants: ParsedVariant[] = (product.offers ?? []).slice(0, 100).map((o) => ({
      colour, size: SIZE.exec(plain(o.sku, 60))?.[1]?.toUpperCase() ?? '', price: Number.isFinite(Number(o.price)) && o.price !== undefined ? Number(o.price) : null,
      currency: plain(o.priceCurrency, 3).toUpperCase() || 'USD', availability: stock(o.availability), note: '',
      url: /^https:\/\/www\.cutsclothing\.com\/products\//.test(o.url ?? '') ? o.url! : url,
    }));
    const images = (product.image ?? []).filter((i) => i.startsWith('https://')).slice(0, 12);
    const text = visibleText($).slice(0, 4000);
    const notes = pack ? ['This is a multi-pack, not a single tee. The price is for the whole pack as listed.'] : [];
    if (variants.some((v) => !v.size)) notes.push('One listed option has no size in its stock code, so its size is left blank.');
    notes.push('No size chart was read for this product. Paste one here to use it.');
    return assemble({
      retailer: 'cuts', url, title, brand: 'Cuts', country: 'US', currency: 'USD', variants, fetchedAt, images, imageUrl: images[0] ?? null, notes,
      category: categoryFrom(name) ?? undefined, fitText: plain(tail, 200),
    }, text, []);
  },
  async discover(net, query) {
    const words = [...new Set([...query.colours, ...query.terms, 'tee'])].join(' ');
    const page = await net.get(`${home}/search?q=${encodeURIComponent(words)}`);
    const $ = cheerio.load(page.text);
    const found = new Map<string, Candidate>();
    // The results themselves are drawn by a script. The page's schema.org data lists the same products.
    const listed = $('script[type="application/ld+json"]').toArray().flatMap((el) => {
      try {
        return (JSON.parse($(el).text()) as { mainEntity?: { itemListElement?: { url?: string }[] } }).mainEntity?.itemListElement ?? [];
      } catch { return []; }
    });
    listed.forEach((item) => {
      let link: URL;
      try { link = new URL(item.url ?? '', home); } catch { return; }
      const handle = handleOf(link);
      if (link.host !== 'www.cutsclothing.com' || !handle || /^(gift-card|vip-membership|\d+)$/.test(handle)) return;
      const url = `${home}/products/${handle}`;
      if (!found.has(url)) found.set(url, { url, title: titleCase(handle.replace(/-/g, ' ')) });
    });
    return [...found.values()].slice(0, 12);
  },
};
export default cuts;
