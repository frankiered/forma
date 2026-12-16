import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { shopifyStore } from '@/retailers/shopify';
import { plain, titleCase } from '@/server/import/facts';

const shop = shopifyStore({ id: 'clubmonaco', label: 'Club Monaco', host: 'clubmonaco.com', brand: 'Club Monaco' });
/** The color of the product group, as the page's schema.org data states it. */
function pageColour(html: string): string {
  const $ = cheerio.load(html);
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const node = JSON.parse($(el).text()) as { color?: unknown };
      if (typeof node.color === 'string' && node.color.trim()) return titleCase(plain(node.color, 80));
    } catch { /* not valid JSON, so not evidence */ }
  }
  return '';
}
const TEE = /\btees?\b|t-?shirt/i;

/** The shop's product file has no color, so it comes from the page's own schema.org data. Each color has its own page. */
const clubMonaco: StoreAdapter = {
  ...shop,
  parse(sources, url, fetchedAt) {
    const product = shop.parse(sources, url, fetchedAt);
    const page = sources.find((s) => s.kind === 'page');
    const colour = page ? pageColour(page.text) : '';
    return colour ? { ...product, variants: product.variants.map((v) => ({ ...v, colour })) } : product;
  },
  /** One request: the men's collection file. Links only. */
  async discover(net) {
    const file = await net.get('https://www.clubmonaco.com/collections/mens-tees-shirts-sweaters/products.json?limit=40', { types: /json/i });
    let products: { handle?: string; title?: string; product_type?: string }[] = [];
    try {
      products = (JSON.parse(file.text) as { products?: typeof products }).products ?? [];
    } catch { /* not a product list, so nothing is offered */ }
    return products
      .filter((p) => p.handle && /^[\w-]+$/.test(p.handle) && (/\btees\b/i.test(p.product_type ?? '') || TEE.test(p.title ?? '')))
      .slice(0, 10).map((p) => ({ url: `https://www.clubmonaco.com/products/${p.handle}`, title: plain(p.title, 120) }));
  },
};

export default clubMonaco;
