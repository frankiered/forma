import type { z } from 'zod';
import type { SearchHit, SearchState, searchView } from '@/contract/v1';
import { LIKELY } from '@/engine/say';
import { compareSizes } from '../services/products';
import { coloursIn } from './query';
import { nameOf, oncePerPiece } from './rank';

type View = z.output<typeof searchView>;
type Facets = SearchState['facets'];
/** A piece that was found, with what is needed to narrow it down. */
export interface Rated {
  hit: SearchHit;
  /** The sizes that are not known to be sold out, all spelled alike. */
  sizes: string[];
  /** The person's own size is in stock. */
  mine: boolean;
  /** How much of the request it lacks. A word that tells kinds apart counts 20. */
  behind: number;
}
/** From here on a piece is another kind than what was asked for. It stays behind in every order, or the cheapest result would be a wrong one. */
const ANOTHER_KIND = 20;
const MOST_CHOICES = 80;

const ticked = (text: string): string[] => text.split('|').map((x) => x.trim().toLowerCase()).filter(Boolean);
const capital = (s: string) => s.replace(/^\p{L}/u, (c) => c.toUpperCase());
/** In our words. What has another name, such as petroleum, is found under "other". */
export const baseColours = (hit: SearchHit): string[] => [...new Set(hit.colours.flatMap((c) => { const known = coloursIn(c); return known.length ? known : ['other']; }))];

/** The same words as on the piece itself. */
const likely = ({ verdict, fit }: SearchHit): boolean => verdict === 'strong' || (verdict === 'try_first' && !!fit && fit.likelihood >= LIKELY);

type Facet = 'stores' | 'brands' | 'colours' | 'sizes' | 'condition' | 'price' | 'inStock' | 'mySize' | 'likely';
interface Seen extends Rated { name: string; colours: string[] }

function tests(v: View, currency: string): Record<Facet, (p: Seen) => boolean> {
  const [stores, brands, colours, sizes] = [ticked(v.stores), ticked(v.brands), ticked(v.colours), ticked(v.sizes)];
  const [min, max] = [v.min === '' ? null : Number(v.min), v.max === '' ? null : Number(v.max)];
  return {
    stores: (p) => !stores.length || stores.includes(p.hit.store?.id ?? ''),
    brands: (p) => !brands.length || brands.includes(p.hit.brand.toLowerCase()),
    colours: (p) => !colours.length || p.colours.some((c) => colours.includes(c)),
    sizes: (p) => !sizes.length || p.sizes.some((s) => sizes.includes(s.toLowerCase())),
    condition: (p) => v.condition === 'any' || p.hit.condition === v.condition,
    price: (p) => (min === null && max === null) || (p.hit.priceFrom !== null && p.hit.currency === currency && p.hit.priceFrom >= (min ?? 0) && p.hit.priceFrom <= (max ?? Infinity)),
    inStock: (p) => v.inStock === 'false' || p.hit.availability === 'in_stock',
    mySize: (p) => v.mySize === 'false' || p.mine,
    likely: (p) => v.likely === 'false' || likely(p.hit),
  };
}

/** Counts pieces and not addresses, because many stores list each color by itself. A choice that is on stays in the list even when nothing is left of it. */
function count(pieces: Seen[], of: (p: Seen) => [value: string, label: string][], on: string[], label: (value: string) => string = capital): Facets['stores'] {
  const all = new Map<string, { label: string; names: Set<string> }>(on.map((v) => [v, { label: label(v), names: new Set() }]));
  for (const p of pieces) {
    for (const [value, l] of of(p)) {
      const key = value.toLowerCase();
      const entry = all.get(key) ?? { label: l, names: new Set<string>() };
      if (!entry.names.size) entry.label = l;
      entry.names.add(p.name);
      all.set(key, entry);
    }
  }
  return [...all].map(([value, x]) => ({ value, label: x.label, count: x.names.size }));
}
const most = (c: Facets['stores'], on: string[]) => {
  const sorted = [...c].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'en'));
  return sorted.filter((x, i) => i < MOST_CHOICES || on.includes(x.value));
};

function inOrder(pieces: Seen[], sort: View['sort'], currency: string): Seen[] {
  if (sort === 'best') return pieces;
  const group = (p: Seen) => (p.behind >= ANOTHER_KIND ? 2 : p.hit.availability === 'out_of_stock' ? 1 : 0);
  // A pound and a dollar cannot be put in one line, so other money comes after ours, and no price at all comes last.
  const money = (p: Seen) => (p.hit.priceFrom === null ? 2 : p.hit.currency === currency ? 0 : 1);
  const way = sort === 'price_down' ? -1 : 1;
  // A strong match was measured, so it goes before any estimate. What nothing is known of goes last, also behind what does not fit.
  const chance = (p: Seen) => (p.hit.verdict === 'strong' ? 2 : p.hit.fit?.likelihood ?? -1);
  const within = sort === 'fit' ? (a: Seen, b: Seen) => chance(b) - chance(a) : sort === 'brand'
    ? (a: Seen, b: Seen) => Number(!a.hit.brand) - Number(!b.hit.brand) || a.hit.brand.localeCompare(b.hit.brand, 'en', { sensitivity: 'base' })
    : (a: Seen, b: Seen) => money(a) - money(b) || (money(a) === 1 ? a.hit.currency.localeCompare(b.hit.currency) : 0) || way * ((a.hit.priceFrom ?? 0) - (b.hit.priceFrom ?? 0));
  return [...pieces].sort((a, b) => group(a) - group(b) || within(a, b));
}

/** Puts everything that was found in the wanted order, leaves out what was not asked for, and says what else could be chosen. */
export function narrow(rated: Rated[], view: View, currency: string): { hits: SearchHit[]; total: number; found: number; facets: Facets } {
  const all: Seen[] = rated.map((p) => ({ ...p, name: nameOf(p.hit), colours: baseColours(p.hit) }));
  const pass = tests(view, currency);
  const names = Object.keys(pass) as Facet[];
  // What each piece fails. A choice is counted with every filter on except its own.
  const fails = all.map((p) => names.filter((f) => !pass[f](p)));
  const but = (own: Facet) => all.filter((_, i) => fails[i]!.every((f) => f === own));
  const unique = (pieces: Seen[]) => new Set(pieces.map((p) => p.name)).size;

  const [stores, brands, colours, sizes] = [ticked(view.stores), ticked(view.brands), ticked(view.colours), ticked(view.sizes)];
  const storeLabel = new Map(all.map((p) => [p.hit.store?.id ?? '', p.hit.store?.name ?? '']));
  const brandLabel = new Map(all.map((p) => [p.hit.brand.toLowerCase(), p.hit.brand]));
  const colourLabel = (c: string) => (c === 'other' ? 'Other colors' : capital(c === 'grey' ? 'gray' : c));
  const prices = but('price').flatMap(({ hit: h }) => (h.priceFrom !== null && h.currency === currency ? [h.priceFrom] : []));
  const byColour = most(count(but('colours'), (p) => p.colours.map((c) => [c, colourLabel(c)]), colours, colourLabel), colours);
  const facets: Facets = {
    stores: most(count(but('stores'), (p) => (p.hit.store ? [[p.hit.store.id, p.hit.store.name]] : []), stores, (v) => storeLabel.get(v) || v), stores),
    brands: most(count(but('brands'), (p) => (p.hit.brand ? [[p.hit.brand, p.hit.brand]] : []), brands, (v) => brandLabel.get(v) ?? v), brands),
    colours: [...byColour.filter((c) => c.value !== 'other'), ...byColour.filter((c) => c.value === 'other')],
    sizes: most(count(but('sizes'), (p) => p.sizes.map((s) => [s, s]), sizes, (v) => v.toUpperCase()), sizes).sort((a, b) => compareSizes(a.label, b.label)).map((s) => ({ ...s, value: s.label })),
    conditions: count(but('condition'), (p) => [[p.hit.condition, { new: 'New', used: 'Used', unknown: 'Not stated' }[p.hit.condition]]], view.condition === 'any' ? [] : [view.condition]).sort((a, b) => a.value.localeCompare(b.value)),
    inStock: unique(but('inStock').filter((p) => p.hit.availability === 'in_stock')), mySize: unique(but('mySize').filter((p) => p.mine)), likely: unique(but('likely').filter((p) => likely(p.hit))),
    price: { min: prices.length ? Math.min(...prices) : null, max: prices.length ? Math.max(...prices) : null },
  };
  const left = inOrder(all.filter((_, i) => !fails[i]!.length), view.sort, currency);
  const hits = oncePerPiece(left.map((p) => p.hit));
  return { hits: hits.slice(0, Math.max(1, Number(view.limit))), total: hits.length, found: unique(all), facets };
}
