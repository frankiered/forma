import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { generic } from '@/retailers/generic';
import { onHost, visibleText, withoutQuery } from '@/retailers/shared';
import { plain } from '@/server/import/facts';

// MR PORTER refuses ordinary requests, so this reads the page the person has open: schema.org data and the visible text.
// Untested on a real page. Only the maker's own style label counts as a style code. The shop's own item number never does.
const STYLE = /(?:designer|brand|maker|manufacturer)\s+style\s*(?:id|code|number|no\.?)?\s*[:#]?\s*([A-Za-z0-9][\w./-]{2,30})/i;

const mrporter: StoreAdapter = {
  id: 'mrporter', label: 'MR PORTER', matches: onHost('mrporter.com'), canonical: withoutQuery,
  parse(sources, url, fetchedAt) {
    const product = generic.parse(sources, url, fetchedAt);
    if (!product.retailer) return product;
    const code = STYLE.exec(visibleText(cheerio.load(sources[0]?.text ?? '')))?.[1];
    // A page title or site name is the shop, not the maker.
    const brand = product.brand.toLowerCase() === 'mr porter' ? '' : product.brand;
    return {
      ...product, retailer: 'mrporter', brand,
      ...(code ? { styleCode: plain(code, 30), evidence: [...product.evidence, { field: 'styleCode', value: plain(code, 30), excerpt: `Designer style: ${code}`, reliability: 'retailer_product' as const }] } : {}),
    };
  },
};

export default mrporter;
