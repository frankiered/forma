import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { onHost, withoutQuery } from '@/retailers/shared';
import { resaleLinked } from '../poshmark/resale';

/**
 * The RealReal refuses ordinary requests, so this reads the page a person has open, from its schema.org product data.
 * It has not been checked against a real The RealReal page: see manifest.json.
 */
const therealreal: StoreAdapter = {
  id: 'therealreal', label: 'The RealReal', matches: onHost('therealreal.com'),
  canonical: (url) => withoutQuery(url),
  parse(sources, url, fetchedAt) {
    const html = sources[0]?.text ?? '';
    const product = resaleLinked({ id: 'therealreal', label: 'The RealReal' }, html, url, fetchedAt);
    const open = cheerio.load(html)('link[rel="canonical"]').attr('href');
    if (open && new URL(open, url).pathname !== new URL(url).pathname) return { ...product, variants: [], measurements: [], sold: undefined, notes: [...product.notes, 'This page belongs to another listing than the address asked for, so nothing was read from it.'] };
    return product;
  },
};
export default therealreal;
