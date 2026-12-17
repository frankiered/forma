import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, sizesOf, tableCharts, visibleText, withoutQuery } from '@/retailers/shared';
import { linkedProduct } from '@/server/import/jsonld';

/**
 * Proper Cloth answers ordinary requests with a security check (see manifest), so this reads the page the person already has open.
 * Each configured piece is individual: there are no standard sizes, and measurements count only when the page states them. Not tested on a real page.
 */
const properCloth: StoreAdapter = {
  id: 'propercloth', label: 'Proper Cloth', matches: onHost('propercloth.com'), canonical: withoutQuery,
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    const notes = linked
      ? ['Proper Cloth makes each piece made to order, so the fit depends on the measurements chosen for it, not on a standard size.']
      : ['The page had no product data, so nothing was read from it.'];
    return assemble({
      retailer: 'propercloth', url, title: linked?.name ?? '', brand: linked ? 'Proper Cloth' : '', variants, fetchedAt, notes, condition: 'new',
      composition: linked?.composition || undefined, imageUrl: linked?.image ?? null, fitText: linked?.description.slice(0, 400) ?? '',
    }, linked ? `${linked.description}\n${visibleText($)}` : '', linked ? tableCharts($, sizesOf(variants), linked.name) : []);
  },
};

export default properCloth;
