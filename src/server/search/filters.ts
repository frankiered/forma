import type { CategoryId } from '@/domain/categories';
import type { HemType } from '@/engine/types';
import type { ParsedVariant } from '../import/types';
import { colourMatches, type ShoppingQuery } from './query';
import { lengthName, readSize } from './size';

export interface ProductFacts {
  brand: string; title: string; composition: string; hemType: HemType; category?: CategoryId;
  condition?: 'new' | 'used' | 'unknown';
  /** Store id. Null when the shop is not in the registry. */
  store?: string | null;
  variants: Pick<ParsedVariant, 'colour' | 'size' | 'length' | 'price' | 'currency' | 'availability'>[];
}
type State = 'yes' | 'unknown' | 'no';
export interface Match {
  status: 'confirmed' | 'possible' | 'excluded';
  /** Filters nobody could confirm. */
  unknown: string[];
  failed: string[];
}
const known = (test: boolean): State => (test ? 'yes' : 'no');

/** "M" means the regular M, so M Short is a different size. A length or system that the shop leaves out stays unknown. */
function sizeState(v: ProductFacts['variants'][number], q: ShoppingQuery): State {
  if (!v.size) return 'unknown';
  const offered = readSize(v.size);
  const length = lengthName(v.length) ?? offered.length;
  if (!q.sizes.some((s) => readSize(s).size === offered.size)) return 'no';
  if (q.sizeSystem && offered.system && q.sizeSystem !== offered.system) return 'no';
  if (length ? length !== (q.length ?? 'regular') : false) return 'no';
  const second = offered.second ?? /^\D{0,2}(\d{2})\D*$/.exec(v.length ?? '')?.[1] ?? null;
  if (q.second && second && second !== q.second) return 'no';
  return (q.second && !second) || (q.length && q.length !== 'regular' && !length) || (q.sizeSystem && !offered.system) ? 'unknown' : 'yes';
}

/** Checks a product against the request. Unknown never counts as a match, and never as a miss. */
export function matchFilters(p: ProductFacts, q: ShoppingQuery): Match {
  const checks: Record<string, State> = {};
  if (p.category && p.category !== q.category) checks.garment = 'no';
  if (q.brands.length) checks.brand = p.brand ? known(q.brands.some((b) => `${p.brand} ${p.title}`.toLowerCase().includes(b.toLowerCase()))) : 'unknown';
  if (q.stores.length) checks.store = p.store === undefined ? 'unknown' : known(q.stores.includes(p.store ?? ''));
  if (q.condition === 'used') checks.condition = !p.condition || p.condition === 'unknown' ? 'unknown' : known(p.condition === 'used');
  else if (q.condition === 'new' && p.condition && p.condition !== 'new') checks.condition = p.condition === 'used' ? 'no' : 'unknown';
  if (q.composition.length) {
    const named = q.composition.every((c) => p.composition.toLowerCase().includes(c));
    const only = /\b100\s?%/.test(p.composition) ? 'yes' : /\d\s?%/.test(p.composition) ? 'no' : 'unknown';
    checks.fabric = !p.composition ? 'unknown' : !named ? 'no' : q.pure ? only : 'yes';
  }
  if (q.hem && q.hem !== 'unknown') checks.hem = p.hemType === 'unknown' ? 'unknown' : known(p.hemType === q.hem);

  // Colour, size, price and stock have to hold for one and the same variant.
  const wants = { colour: q.colours.length > 0, size: q.sizes.length > 0, price: q.maxPrice !== null, stock: q.inStockOnly };
  const perVariant = p.variants.map((v) => {
    const r: Record<string, State> = {};
    if (wants.colour) r.colour = v.colour ? known(q.colours.some((c) => colourMatches(c, v.colour))) : 'unknown';
    if (wants.size) r.size = sizeState(v, q);
    if (wants.price) r.price = v.price === null || v.currency !== q.currency ? 'unknown' : known(v.price <= q.maxPrice!);
    if (wants.stock) r.stock = v.availability === 'unknown' ? 'unknown' : known(v.availability === 'in_stock');
    return r;
  });
  const count = (r: Record<string, State>, s: State) => Object.values(r).filter((x) => x === s).length;
  const best = perVariant.sort((a, b) => count(a, 'no') - count(b, 'no') || count(a, 'unknown') - count(b, 'unknown'))[0];
  Object.assign(checks, best ?? Object.fromEntries(Object.entries(wants).filter(([, w]) => w).map(([k]) => [k, 'unknown'])));

  const names = (s: State) => Object.keys(checks).filter((k) => checks[k] === s);
  const [failed, unknown] = [names('no'), names('unknown')];
  return { status: failed.length ? 'excluded' : unknown.length ? 'possible' : 'confirmed', unknown, failed };
}
