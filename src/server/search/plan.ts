import { adapterFor, storeById } from '@/retailers';
import type { StoreAdapter, StoreManifest } from '@/retailers/contract';
import { storeNames } from './names';
import type { ShoppingQuery } from './query';

export interface SearchPlan {
  /** Ids of the stores that are asked for links. */
  ask: string[];
  /** The stores' own search pages, for the person to open. */
  openAtStore: { store: { id: string; name: string }; url: string }[];
  /** Hosts a web search may look at. Empty means any. */
  domains: string[];
  messages: string[];
}
/** Each of these gets a small request of its own, four at a time. */
const MOST_ASKED = 12;
const MOST_LINKS = 8;
const GROUPS: StoreManifest['group'][] = ['core', 'everyday', 'premium', 'multibrand', 'resale'];

export type AdapterOf = (id: string) => StoreAdapter | undefined;
/** A store whose record does not allow requests has no `discover` here, whatever code exists for it. */
export const registryAdapter: AdapterOf = (id) => {
  const store = storeById(id);
  return store && adapterFor(new URL(store.home));
};

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Short, because a shop's own search finds little with many words. */
function wordsFor(q: ShoppingQuery, ownBrandOnly: boolean): string {
  const kind = q.category === 'tshirt' ? 't-shirt' : q.category;
  return [...(ownBrandOnly ? [] : q.brands.slice(0, 1)), ...q.colours.slice(0, 1), ...q.composition.slice(0, 1), ...q.fitWords.slice(0, 1), ...q.terms.slice(0, 2), kind].join(' ');
}

function searchLink(m: StoreManifest, text: string): string | null {
  if (!m.searchUrl) return null;
  const address = m.searchUrl.replaceAll('{q}', encodeURIComponent(text));
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  return url.protocol === 'https:' && m.hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`)) ? url.href : null;
}

/** Picks a few stores for one request: some that may be asked, and links to their own search for the rest. Liked brands only change the order here. */
export function planSearch(q: ShoppingQuery, stores: StoreManifest[], { adapterOf = registryAdapter, likedBrands = [] }: { adapterOf?: AdapterOf; likedBrands?: string[] } = {}): SearchPlan {
  const plan: SearchPlan = { ask: [], openAtStore: [], domains: [], messages: [] };
  if (!q.clear) return plan;

  const brandOf = new Map(storeNames(stores).map((n) => [n.id, n]));
  const isBrand = (m: StoreManifest, brands: string[]) => !brandOf.get(m.id)!.many && brands.some((b) => b.toLowerCase() === brandOf.get(m.id)!.brand.toLowerCase());
  const mayAsk = (m: StoreManifest) => ['verified', 'partial'].includes(m.capabilities.discovery.status) && !!adapterOf(m.id)?.discover;
  const sells = (m: StoreManifest) => q.condition === 'any' || m.condition === 'mixed' ? q.condition !== 'new' : m.condition === q.condition;

  const named = stores.filter((m) => q.stores.includes(m.id));
  const open = stores.filter((m) => sells(m) && (!q.brands.length || isBrand(m, q.brands) || brandOf.get(m.id)!.many));
  const score = (m: StoreManifest) => (isBrand(m, q.brands) ? 0 : 100) + (isBrand(m, likedBrands) ? 0 : 50) + (mayAsk(m) ? 0 : 20) + (m.searchUrl ? 0 : 10) + GROUPS.indexOf(m.group);
  const pool = (q.stores.length ? named : open).map((m) => ({ m, s: score(m) })).sort((a, b) => a.s - b.s).map((x) => x.m);

  // The lists that the stores publish, and that Forma can read, are their tees.
  const tees = q.category === 'tshirt';
  if (tees) plan.ask = pool.filter(mayAsk).slice(0, MOST_ASKED).map((m) => m.id);
  for (const m of pool) {
    const url = searchLink(m, wordsFor(q, !brandOf.get(m.id)!.many));
    if (url && plan.openAtStore.length < MOST_LINKS) plan.openAtStore.push({ store: { id: m.id, name: m.name }, url });
  }
  const chosen = pool.filter((m) => q.stores.length || plan.ask.includes(m.id) || plan.openAtStore.some((o) => o.store.id === m.id)).slice(0, MOST_LINKS);
  plan.domains = chosen.map((m) => m.hosts[0]!);

  const unknown = q.stores.filter((id) => !named.some((m) => m.id === id));
  if (unknown.length) plan.messages.push('One of the stores you picked is not in Forma’s list.');
  if (!tees) {
    plan.messages.push(`Forma looks for tees by itself, and for nothing else yet. ${plan.openAtStore.length ? 'Use the links to search at the stores, then share' : 'Open a store yourself, and share'} the piece you like.`);
    return plan;
  }
  const closed = named.filter((m) => !mayAsk(m));
  // Only where nothing else is left to do. A store that was asked needs no link.
  const missing = closed.filter((m) => !searchLink(m, ''));
  if (closed.length) plan.messages.push(`Forma cannot search ${list(closed.map((m) => m.name))} by itself.${missing.length < closed.length ? ' Open the search at the store instead.' : ''}${missing.length ? ` Open ${closed.length === 1 ? 'it' : list(missing.map((m) => m.name))} yourself and share the product page.` : ''}`);
  if (!named.length && !plan.ask.length) plan.messages.push(`No store that fits this can be searched automatically. ${plan.openAtStore.length ? 'Use the links, or paste' : 'Paste'} the address of a product.`);
  return plan;
}
