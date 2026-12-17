import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { onHost, withoutQuery } from '@/retailers/shared';
import { resaleLinked } from '@/retailers/resale';
import { poshmarkLists } from './lists';

const ID = /-([0-9a-f]{24})$/;

/** Reads the public listing page. Its schema.org data has no size, so the size, stock and seller come from the page's own state. */
const poshmark: StoreAdapter = {
  id: 'poshmark', label: 'Poshmark', matches: onHost('poshmark.com'),
  lists: poshmarkLists,
  canonical: (url) => `https://poshmark.com${withoutQuery(url).replace(/^https:\/\/[^/]+/, '')}`,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url: page.url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const html = sources[0]?.text ?? '';
    const $ = cheerio.load(html);
    const wanted = ID.exec(new URL(url).pathname)?.[1];
    const at = html.search(/"listingDetails":\{"id":"[0-9a-f]{24}"/);
    const slice = at >= 0 ? html.slice(at, at + 9000) : '';
    const stateId = /"id":"([0-9a-f]{24})"/.exec(slice)?.[1];
    const stock = /"inventory":\{"status":"([a-z_]*)"/.exec(slice)?.[1] ?? '';
    const sizes = [...slice.matchAll(/"size_id":"([^"]{1,40})","quantity_available":(\d+)/g)];
    const size = sizes[0]?.[1] ?? '';
    const condition = /"condition":"([a-z_]*)"/.exec(slice)?.[1] ?? '';
    const gone = !!slice && (/sold|reserved|not_for_sale/i.test(stock) || (sizes.length > 0 && sizes.every((m) => m[2] === '0')));
    const seller = $('a[data-et-name="seller"]').first().attr('aria-label') ?? '';
    const ldId = /"productID":"([0-9a-f]{24})"/.exec(html)?.[1];
    const base = resaleLinked({ id: 'poshmark', label: 'Poshmark' }, html, url, fetchedAt, { size, seller, condition });
    if ((wanted && ldId && wanted !== ldId) || (wanted && stateId && wanted !== stateId)) {
      return { ...base, variants: [], measurements: [], sold: undefined, notes: [...base.notes, 'This page belongs to another listing than the address asked for, so nothing was read from it.'] };
    }
    const variants = base.variants.map((v) => (gone ? { ...v, availability: 'out_of_stock' as const } : v));
    const notes = [...base.notes];
    if (!size) notes.push('The listing page did not show a size.');
    if (sizes.some((m) => Number(m[2]) > 1)) notes.push('The seller lists more than one of this size; availability is for the listing as a whole.');
    if (sizes.length > 1) notes.push('The listing offers more than one size; only the first is shown.');
    return { ...base, variants, notes, ...(gone ? { sold: true } : {}) };
  },
};
export default poshmark;
