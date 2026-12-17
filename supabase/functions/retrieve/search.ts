import type { ParsedProduct } from '@/server/import/types';
import type { FetchResult, Net } from '@/server/net/problem';
import { list } from '@/domain/words';
import { storeById } from '@/retailers';
import { discover, readCandidates } from '@/server/search/discover';
import type { SearchPlan } from '@/server/search/plan';
import type { SearchProvider } from '@/server/search/providers';
import type { ShoppingQuery } from '@/server/search/query';
import { notMatched } from '@/server/search/rank';
import type { SearchJobResult } from '@/server/services/ports';
import { describePage } from './read';

const STORES_AT_ONCE = 6;
const PAGES_AT_ONCE = 3;
/** About how many pages one search opens in all, shared between the stores. */
const PAGES = 24;
const MOST_PAGES = 8;
const FEWEST_PAGES = 3;
const MOST_PRODUCTS = 40;

/** One store, or the search services. Small enough for one request: the platform gives each request 2 s of processor time and 256 MB. */
export interface Part { query: ShoppingQuery; ask: string[]; domains: string[]; services: boolean; pages: number }
/** `links` is how many pieces the store offered, and `dropped` how many pages were read and did not match. Both are added up over the stores before anything is said. */
export type PartResult = SearchJobResult & { dropped: number; links: number; /** When a store offered nothing: what it sent, for the person who looks after Forma. */ about?: string };
type Found = (soFar: SearchJobResult, message: string) => Promise<void>;

/** Finds the links of one store, then reads those that promise most, a few at a time. Whole pages, because the price, its currency and the measurements are often only there. */
export async function searchPart(part: Part, o: { net: Net; providers: SearchProvider[]; signal: AbortSignal; found?(soFar: PartResult, message: string): Promise<void> }): Promise<PartResult> {
  const { net, signal } = o;
  const plan: SearchPlan = { ask: part.ask, openAtStore: [], domains: part.domains, messages: [] };
  let last: FetchResult | undefined;
  const watched: Net = { get: async (url, options) => (last = await net.get(url, options)) };
  const links = await discover(part.query, plan, { net: watched, providers: o.providers, signal });
  const out: PartResult = { products: [], unverified: [], messages: links.messages, dropped: 0, links: links.candidates.length };
  if (!out.links && last) out.about = describePage(last).about;
  // A page that did not fit beside the others may well fit alone, so this says what to do.
  const heavy = (u: SearchJobResult['unverified'][number]) => (u.reason.startsWith('This was too much to read at once') ? { ...u, reason: 'Too heavy to read during a search. Paste its link to have it read on its own.' } : u);
  const waiting = links.candidates.slice(0, Math.min(part.pages, MOST_PAGES));
  const total = waiting.length;
  let done = 0;

  async function work(): Promise<void> {
    for (let c = waiting.shift(); c && !signal.aborted; c = waiting.shift()) {
      const r = await readCandidates(part.query, [c], { net, signal, limit: 1, light: false });
      if (signal.aborted) return;
      for (const p of r.products) if (!out.products.some((x) => x.url === p.url)) out.products.push(p);
      out.unverified.push(...r.unverified.map(heavy));
      if (r.messages.includes(notMatched(1))) out.dropped++;
      done++;
      await o.found?.({ ...out, products: [...out.products], unverified: [...out.unverified] }, `Looked at ${done} of ${total} pages`);
    }
  }
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, work));
  return out;
}

const nameOf = (p: Part): string => (p.services ? 'The web search' : storeById(p.ask[0]!)?.name ?? p.ask[0]!);
const worded = (r: PartResult): SearchJobResult => ({ products: r.products, unverified: r.unverified, messages: [...r.messages, ...(r.dropped ? [notMatched(r.dropped)] : [])] });

/**
 * Asks every planned store in a request of its own, a few at a time, and hands over what it has after each one. `part` does one of them.
 * A store that breaks costs only its own results. The API scores and orders everything.
 */
export async function search(query: ShoppingQuery, plan: SearchPlan, o: { services: boolean; signal: AbortSignal; part(p: Part, found?: (soFar: PartResult, message: string) => Promise<void>): Promise<PartResult>; found: Found }): Promise<SearchJobResult> {
  const sources = [...plan.ask.map((id) => ({ ask: [id], services: false })), ...(o.services ? [{ ask: [], services: true }] : [])];
  const pages = Math.min(MOST_PAGES, Math.max(FEWEST_PAGES, Math.floor(PAGES / Math.max(1, sources.length))));
  const parts: Part[] = sources.map((s) => ({ query, ...s, domains: s.services ? plan.domains : [], pages }));
  // A single store shows its pages as they come in.
  if (parts.length === 1) return worded(await o.part(parts[0]!, (soFar, message) => o.found(worded(soFar), message)));

  const products = new Map<string, ParsedProduct>();
  const all: PartResult = { products: [], unverified: [], messages: [], dropped: 0, links: 0 };
  /** Stores that answered and offered nothing. Named at the end, because a store that is silent looks like one that was never asked. */
  const empty: string[] = [];
  let next = 0;
  let done = 0;
  async function work(): Promise<void> {
    while (next < parts.length && !o.signal.aborted) {
      const p = parts[next++]!;
      try {
        const r = await o.part(p);
        for (const x of r.products) if (products.size < MOST_PRODUCTS && !products.has(x.url)) products.set(x.url, x);
        all.unverified.push(...r.unverified);
        all.messages.push(...r.messages);
        all.dropped += r.dropped;
        if (!r.links && !r.messages.length && !p.services) empty.push(nameOf(p));
      } catch {
        if (o.signal.aborted) return;
        all.messages.push(`${nameOf(p)} could not be searched this time.`);
      }
      all.products = [...products.values()];
      done++;
      await o.found(worded(all), `Looked at ${done} of ${parts.length} stores`);
    }
  }
  await Promise.all(Array.from({ length: STORES_AT_ONCE }, work));
  if (empty.length) all.messages.push(`${list(empty.sort())} had no tee to offer for these words.`);
  return worded(all);
}
