import type { SearchHit } from '@/contract/v1';
import { LIKELY, MAYBE } from '@/engine/say';
import type { Verdict } from '@/engine/types';
import { storeById } from '@/retailers';
import type { ParsedProduct } from '../import/types';
import { matchFilters, type Match, type ProductFacts } from './filters';
import type { ShoppingQuery } from './query';

/** In steps, because two estimates a little apart say the same. Inside a step the pieces keep the order of their stores. Nothing known stands in the middle. */
const fitStep = ({ verdict, fit }: SearchHit): number => {
  if (verdict === 'strong' || verdict === 'skip') return verdict === 'strong' ? 0 : 5;
  return !fit ? (verdict === 'try_first' ? 1 : 3) : fit.likelihood >= LIKELY ? 1 : fit.likelihood >= MAYBE ? 2 : 4;
};

/** A page nobody read says nothing about price or stock. */
const honest = (h: SearchHit): SearchHit => (h.checkedAt || h.productId ? h : { ...h, priceFrom: null, availability: 'unknown', sizesInStock: [], match: 'possible', notConfirmed: [...new Set([...h.notConfirmed, 'price', 'stock'])] });

/**
 * Pieces that carry more of the words first, then the best match, the local fit verdict and liked brands. A liked brand never passes a better match or a better fit.
 * Otherwise they stay in the order they came in. `behind` counts the words that a piece lacks.
 */
export function rankHits(hits: SearchHit[], { likedBrands = [], behind }: { likedBrands?: string[]; behind?: Map<string, number> } = {}): SearchHit[] {
  const liked = new Set(likedBrands.map((b) => b.toLowerCase()));
  const order = (h: SearchHit) => [behind?.get(h.url) ?? 0, h.match === 'confirmed' ? 0 : 1 + h.notConfirmed.length, fitStep(h), liked.has(h.brand.toLowerCase()) ? 0 : 1];
  const sorted = hits.map(honest).map((h) => ({ h, by: order(h) })).sort((a, b) => a.by[0]! - b.by[0]! || a.by[1]! - b.by[1]! || a.by[2]! - b.by[2]! || a.by[3]! - b.by[3]!).map((x) => x.h);
  const seen = new Set<string>();
  return sorted.filter((h) => !seen.has(h.url) && seen.add(h.url));
}

/** `The Linen Pant | Black` and `The Linen Pant | Navy` are one piece with two addresses. One that the person has saved stays by itself. */
export function nameOf(h: SearchHit): string {
  const name = h.colours.reduce((t, c) => t.replace(c.toLowerCase(), ' '), h.title.toLowerCase());
  return `${h.productId ?? ''}:${h.store?.id ?? h.url}:${h.brand.toLowerCase()}:${name.replace(/[^\p{L}\d]+/gu, ' ').trim()}`;
}
/** Many stores list each color by itself. The first of them stays, because the hits are in order, and it names the colors of the others. */
export function oncePerPiece(hits: SearchHit[]): SearchHit[] {
  const kept = new Map<string, SearchHit>();
  for (const h of hits) {
    const same = kept.get(nameOf(h));
    if (same) same.colours = [...new Set([...same.colours, ...h.colours])].slice(0, 30);
    else kept.set(nameOf(h), { ...h });
  }
  return [...kept.values()];
}

/** What the page says, or else what the store sells. A store that sells both leaves it unknown. */
const conditionOf = (p: ParsedProduct): 'new' | 'used' | 'unknown' => {
  const store = storeById(p.retailer);
  return p.condition ?? (store && store.condition !== 'mixed' ? store.condition : 'unknown');
};
export const factsOf = (p: ParsedProduct): ProductFacts => ({ ...p, store: storeById(p.retailer)?.id ?? null, condition: conditionOf(p) });
export const notMatched = (n: number): string => `${n} ${n === 1 ? 'page was' : 'pages were'} read and did not match your filters.`;

/** A hit from a page that was read. The fit is added later, because it is worked out where the measurements are. */
export function hitFrom(p: ParsedProduct, match: Match): SearchHit {
  const store = storeById(p.retailer);
  const inStock = p.variants.filter((v) => v.availability === 'in_stock');
  const currency = p.variants.find((v) => v.price !== null)?.currency ?? p.currency;
  const prices = p.variants.filter((v) => v.price !== null && v.currency === currency).map((v) => v.price!);
  return {
    productId: null, url: p.url, title: p.title, brand: p.brand, store: store ? { id: store.id, name: store.name } : null, imageUrl: p.imageUrl, composition: p.composition, hemType: p.hemType,
    condition: conditionOf(p), priceFrom: prices.length ? Math.min(...prices) : null, currency,
    colours: [...new Set(p.variants.map((v) => v.colour).filter(Boolean))], sizesInStock: [...new Set(inStock.map((v) => [v.size, v.length].filter(Boolean).join(' ')).filter(Boolean))],
    availability: p.sold ? 'out_of_stock' : inStock.length ? 'in_stock' : p.variants.length && p.variants.every((v) => v.availability === 'out_of_stock') ? 'out_of_stock' : 'unknown',
    checkedAt: p.fetchedAt, match: match.status === 'confirmed' ? 'confirmed' : 'possible', notConfirmed: match.unknown, verdict: null, closestSize: null, fit: null,
  };
}

/** A page that was read and scored against the owner's garments. `productId` is set once the product was saved. */
export interface ScoredProduct { product: ParsedProduct; verdict: Verdict | null; closestSize: string | null; fit?: SearchHit['fit']; productId?: string | null }

/** Turns scored pages into the answer. The full request is checked here, with the size, because the job never had it. */
export function searchHits(scored: ScoredProduct[], query: ShoppingQuery, { likedBrands = [] }: { likedBrands?: string[] } = {}): { hits: SearchHit[]; messages: string[] } {
  const checked = scored.map((s) => ({ ...s, match: matchFilters(factsOf(s.product), query) }));
  const fits = checked.filter((s) => s.match.status !== 'excluded');
  return {
    hits: rankHits(fits.map((s) => ({ ...hitFrom(s.product, s.match), productId: s.productId ?? null, verdict: s.verdict, closestSize: s.closestSize, fit: s.fit ?? null })), { likedBrands }),
    messages: fits.length < checked.length ? [notMatched(checked.length - fits.length)] : [],
  };
}
