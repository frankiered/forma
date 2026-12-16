import type { ParsedProduct } from '@/server/import/types';
import type { Net } from '@/server/net/problem';
import { discover, readCandidates } from '@/server/search/discover';
import type { SearchPlan } from '@/server/search/plan';
import type { Candidate, SearchProvider } from '@/server/search/providers';
import type { ShoppingQuery } from '@/server/search/query';
import { notMatched } from '@/server/search/rank';
import type { SearchJobResult } from '@/server/services/ports';

const MOST_PAGES = 8;
const AT_ONCE = 3;

/** Finds links, then reads their pages a few at a time, and hands over what it has after each one. The API scores and orders them. */
export async function search(query: ShoppingQuery, plan: SearchPlan, o: { net: Net; providers: SearchProvider[]; signal: AbortSignal; found(soFar: SearchJobResult, message: string): Promise<void> }): Promise<SearchJobResult> {
  const { net, signal } = o;
  const links = await discover(query, plan, { net, providers: o.providers, signal });
  const products = new Map<string, ParsedProduct>();
  const unverified: SearchJobResult['unverified'] = [];
  const waiting = links.candidates.slice(0, MOST_PAGES);
  const left: Candidate[] = links.candidates.slice(MOST_PAGES);
  const total = waiting.length;
  let dropped = 0;
  let done = 0;

  const soFar = (messages: string[]): SearchJobResult => ({ products: [...products.values()], unverified: [...unverified], messages });
  async function work(): Promise<void> {
    for (let c = waiting.shift(); c && !signal.aborted; c = waiting.shift()) {
      const r = await readCandidates(query, [c], { net, signal, limit: 1 });
      if (signal.aborted) return;
      for (const p of r.products) if (!products.has(p.url)) products.set(p.url, p);
      unverified.push(...r.unverified);
      if (!r.products.length && !r.unverified.length) {
        if (r.messages.includes(notMatched(1))) dropped++;
        else left.push(c);
      }
      done++;
      await o.found(soFar(links.messages), `Checked ${done} of ${total} pages`);
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  // With a limit of zero this reads nothing and only words the note about links that were left out.
  const note = left.length ? (await readCandidates(query, left, { net, limit: 0 })).messages : [];
  return soFar([...links.messages, ...(dropped ? [notMatched(dropped)] : []), ...note]);
}
