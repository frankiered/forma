import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { visibleText } from '@/retailers/shared';
import { shopifyStore } from '@/retailers/shopify';
import { plain } from '@/server/import/facts';

const COLLECTION = 'https://www.endclothing.com/en-us/collections/mens-t-shirts/products.json?limit=50';

/** END. runs on Shopify and sells other makers' goods, so the vendor on each product is the brand. Its public collection file lists tees. */
const base = shopifyStore({ id: 'endclothing', label: 'END. Clothing', host: 'endclothing.com' });

const endclothing: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const product = base.parse(sources, url, fetchedAt);
    const page = sources.find((s) => s.kind !== 'data')?.text ?? '';
    const text = visibleText(cheerio.load(page));
    const code = /Style Code:\s*([A-Za-z0-9][\w./-]{2,30})/.exec(text)?.[1];
    // The size table on END. pages converts size labels between countries. It holds no garment measurements.
    const converts = /EU\/FR\/IT/.test(text) && /UK\/US/.test(text);
    const notes = converts ? [...product.notes.filter((n) => !/does not say inches or centimeters/.test(n)), 'The size table converts size labels between countries. It has no garment measurements.'] : product.notes;
    return { ...product, notes, ...(code ? { styleCode: code, evidence: [...product.evidence, { field: 'styleCode', value: code, excerpt: `Style Code: ${code}`, reliability: 'retailer_product' as const }] } : {}) };
  },
  async discover(net) {
    const file = await net.get(COLLECTION, { types: /json/i });
    let products: { handle?: string; vendor?: string; product_type?: string; title?: string }[] = [];
    try {
      products = (JSON.parse(file.text) as { products?: typeof products }).products ?? [];
    } catch { return []; }
    return products
      .filter((p) => p.handle && /^[\w-]+$/.test(p.handle) && /t-?shirt|tee/i.test(p.product_type ?? ''))
      .map((p) => ({ url: `https://www.endclothing.com/products/${p.handle}`, title: plain(`${p.vendor ?? ''} ${p.title ?? ''}`, 120) }));
  },
};

export default endclothing;
