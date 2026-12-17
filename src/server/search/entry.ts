import { STORE_MANIFESTS } from '@/retailers';
import type { StoreManifest } from '@/retailers/contract';
import { storeNames } from './names';
import { parseRequest, type ShoppingQuery } from './query';

export type Entry = { kind: 'url'; url: string } | { kind: 'request'; query: ShoppingQuery };

/** What was typed or shared: an address to import, or a request to search for. */
export function readEntry(text: string, stores: StoreManifest[] = STORE_MANIFESTS): Entry {
  const query = parseRequest(text, storeNames(stores));
  if (query.url) return { kind: 'url', url: query.url };
  // A shared message often has the link in the middle of a sentence.
  const link = /https?:\/\/[^\s<>"]+/i.exec(text.slice(0, 4000))?.[0].replace(/[.,;:!?)\]]+$/, '');
  return link ? { kind: 'url', url: link } : { kind: 'request', query };
}

/** The request as the contract's filters, so both clients can show and change it. */
export const understood = (q: ShoppingQuery) => ({
  brand: q.brands.join(', ').slice(0, 60), colour: q.colours.join(', ').slice(0, 40), composition: q.composition.join(', ').slice(0, 60), hem: q.hem && q.hem !== 'unknown' ? q.hem : ('' as const),
  size: [q.sizeSystem, [q.sizes[0], q.second].filter(Boolean).join('x'), q.length].filter(Boolean).join(' ').slice(0, 20), maxPrice: q.maxPrice === null ? '' : String(q.maxPrice), currency: q.currency, inStockOnly: q.inStockOnly, condition: q.condition, stores: q.stores,
  category: q.category, fitWords: q.fitWords,
});
