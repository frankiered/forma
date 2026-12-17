import * as cheerio from 'cheerio';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { StoreAdapter } from './contract';
import { assemble, sizesOf, tableCharts } from './shared';

/** Reads any public shop page that carries standard product data. */
export const generic: StoreAdapter = {
  id: 'generic', label: 'Other shop', matches: () => true,
  canonical: (url) => {
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|srsltid|mc_)/i.test(key)) url.searchParams.delete(key);
    url.hash = '';
    return url.href;
  },
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url: page.url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const meta = (p: string) => plain($(`meta[property="${p}"],meta[name="${p}"]`).attr('content') ?? '', 400);
    const isProduct = !!linked || /^product/i.test(meta('og:type')) || !!meta('product:price:amount');
    const variants = linked?.variants.length ? linked.variants : [];
    if (isProduct && !variants.length && meta('product:price:amount')) {
      variants.push({ colour: '', size: '', price: Number(meta('product:price:amount')) || null, currency: meta('product:price:currency').toUpperCase().slice(0, 3), availability: 'unknown', note: '', url });
    }
    const charts = tableCharts($, sizesOf(variants), linked?.name || meta('og:title'));
    const description = linked?.description || meta('og:description');
    const og = meta('og:image');
    return assemble({
      retailer: isProduct ? 'generic' : '', url, title: linked?.name || meta('og:title'), brand: linked?.brand || meta('og:site_name').slice(0, 80), composition: linked?.composition || undefined,
      imageUrl: linked?.image ?? (/^https:\/\//.test(og) ? og : null), variants, fetchedAt, fitText: description.slice(0, 400),
    }, description, charts);
  },
};
