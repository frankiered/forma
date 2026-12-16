import { adapterFor } from '@/retailers';
import { importUrl } from '../import/importUrl';
import { plain } from '../import/facts';
import type { ParsedProduct } from '../import/types';
import { checkAddress } from '../net/check';
import { FetchProblem, type Net } from '../net/problem';
import { matchFilters } from './filters';
import { promising } from './promising';
import { registryAdapter, type AdapterOf, type SearchPlan } from './plan';
import type { Candidate, SearchProvider } from './providers';
import { forStores, type ShoppingQuery } from './query';
import { factsOf, notMatched } from './rank';

const MOST_CANDIDATES = 16;
const MOST_PAGES = 8;
class Cancelled extends Error {}

/** Stops waiting at once when the person cancels. A request that is already out is left to end by itself. */
function stoppable<T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
  if (!signal) return work();
  if (signal.aborted) return Promise.reject(new Cancelled());
  return new Promise<T>((done, fail) => {
    const stop = () => fail(new Cancelled());
    signal.addEventListener('abort', stop, { once: true });
    work().then(done, fail).finally(() => signal.removeEventListener('abort', stop));
  });
}
const guarded = (net: Net, signal?: AbortSignal): Net => ({ get: (url, options) => stoppable(signal, () => net.get(url, options)) });

/** What a search page says about price and stock is old or wrong, so it is not repeated. */
const nameOnly = (title: string): string => plain(title.slice(0, 300))
  .replace(/[$€£]\s?\d[\d.,]*(?:\s?(?:usd|eur|gbp))?|\b\d[\d.,]*\s?(?:usd|eur|gbp|€|£)|\b\d+\s?% off\b|\b(?:in stock|sold out|out of stock|on sale|free shipping|low stock|only \d+ left)\b/gi, ' ')
  .replace(/[\s\-–—|,·:]+$/, '').replace(/(\s[-–—|,·:])(?:\s+[-–—|,·:])+/g, '$1').replace(/\s+/g, ' ').trim();

export interface Discovery { candidates: Candidate[]; messages: string[]; partial: boolean; cancelled: boolean }

/** Collects links from the planned stores and search services. One that fails is named, and the others still count. */
export async function discover(query: ShoppingQuery, plan: SearchPlan, o: { net: Net; adapterOf?: AdapterOf; providers?: SearchProvider[]; signal?: AbortSignal }): Promise<Discovery> {
  const q = forStores(query);
  const net = guarded(o.net, o.signal);
  const sources = [
    ...plan.ask.flatMap((id) => (o.adapterOf ?? registryAdapter)(id) ?? []).filter((a) => a.discover).map((a) => ({ label: a.label, run: () => a.discover!(net, q), owns: (url: URL) => a.matches(url) })),
    ...(query.clear ? (o.providers ?? []) : []).filter((p) => p.supports(q)).map((p) => ({ label: p.label, run: () => p.search(q, net, { domains: plan.domains, signal: o.signal }), owns: () => true })),
  ];
  const out: Discovery = { candidates: [], messages: [], partial: false, cancelled: false };
  const found = await Promise.all(sources.map(async (s) => {
    try {
      return (await stoppable(o.signal, s.run)).map((c) => ({ ...c, owns: s.owns }));
    } catch (error) {
      if (error instanceof Cancelled || o.signal?.aborted) out.cancelled = true;
      else {
        out.partial = true;
        out.messages.push(`${s.label} could not be searched. ${error instanceof FetchProblem ? error.message : 'Something went wrong there.'}`);
      }
      return [];
    }
  }));

  const kept = new Map<string, Candidate>();
  for (const c of found.flat()) {
    try {
      const address = checkAddress(c.url);
      if (!c.owns(address)) continue;
      const url = adapterFor(address).canonical(address);
      if (!kept.has(url)) kept.set(url, { url, title: nameOnly(c.title) });
    } catch { /* not a public page, so it is not offered at all */ }
  }
  out.candidates = promising([...kept.values()], q).slice(0, MOST_CANDIDATES);
  if (out.cancelled) out.messages.push('The search was stopped.');
  return out;
}

export interface Reading { products: ParsedProduct[]; unverified: { url: string; title: string; reason: string }[]; messages: string[] }

/**
 * Reads the pages behind the links and hands the products back as they are. Nothing here knows the wardrobe, so hits, fit and order are
 * made later by `searchHits`. A link that could not be read stays a link, without a price or stock.
 */
export async function readCandidates(query: ShoppingQuery, candidates: Candidate[], o: { net: Net; signal?: AbortSignal; limit?: number; light?: boolean }): Promise<Reading> {
  const out: Reading = { products: [], unverified: [], messages: [] };
  const net = guarded(o.net, o.signal);
  const limit = Math.min(o.limit ?? MOST_PAGES, MOST_PAGES);
  const seen = new Set<string>();
  let dropped = 0;
  let skipped = Math.max(0, candidates.length - limit);
  let cancelled = false;

  await Promise.all(candidates.slice(0, limit).map(async (c) => {
    const leave = (reason: string) => out.unverified.push({ url: c.url, title: c.title, reason });
    try {
      const r = await stoppable(o.signal, () => importUrl(net, c.url, { light: o.light ?? true }));
      if (r.status === 'not_a_product') skipped++;
      else if (r.status !== 'ok') leave(r.message);
      else if (!seen.has(r.product.url)) {
        seen.add(r.product.url);
        if (matchFilters(factsOf(r.product), query).status === 'excluded') dropped++;
        else out.products.push(r.product);
      }
    } catch (error) {
      if (error instanceof Cancelled || o.signal?.aborted) cancelled = true;
      else leave('The page could not be read.');
    }
  }));
  if (dropped) out.messages.push(notMatched(dropped));
  if (skipped) out.messages.push(`${skipped} ${skipped === 1 ? 'link was' : 'links were'} left out because ${skipped === 1 ? 'it was' : 'they were'} not single products or came after the page limit.`);
  if (cancelled) out.messages.push('The search was stopped.');
  return out;
}
