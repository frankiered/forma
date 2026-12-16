import { sizeFacts } from './names';
import { sellerOf } from './offers';
import { sameProduct, type ListedMeasurement, type Listing } from './same';

/** A finished measurement with the page and the store it first came from. It has no price and no stock. */
export interface SharedMeasurement extends Pick<ListedMeasurement, 'size' | 'field' | 'cm' | 'originalValue' | 'originalUnit' | 'method' | 'landmark' | 'reliability' | 'excerpt'> { sourceUrl: string; store: string }
export interface MeasurementConflict { size: string; field: string; values: Pick<SharedMeasurement, 'cm' | 'originalValue' | 'originalUnit' | 'sourceUrl' | 'store'>[] }
export interface Shared { copied: SharedMeasurement[]; supporting: SharedMeasurement[]; conflicts: MeasurementConflict[]; reasons: string[] }

/** Two pages that round differently do not disagree. */
const ROUNDING_CM = 0.5;

/** Only what a shop states about the finished garment on its own product page. Never a general chart, a chat, or somebody's own number. */
const stated = (p: Listing) => p.measurements.filter((m) => m.reliability === 'retailer_product' && (m.origin ?? 'import') === 'import');
const withSource = (m: ListedMeasurement, p: Listing, size: string): SharedMeasurement => ({
  size, field: m.field, cm: m.cm, originalValue: m.originalValue, originalUnit: m.originalUnit, method: m.method, landmark: m.landmark, reliability: m.reliability, excerpt: m.excerpt, sourceUrl: m.sourceUrl ?? p.url, store: m.store ?? sellerOf(p).store,
});

/**
 * Finished measurements that also hold for another listing of the same garment. They are copied only for a size that listing sells.
 * Numbers that disagree are all shown, and none of them is copied or averaged.
 */
export function shareMeasurements(from: Listing, to: Listing): Shared {
  const { verdict, supports, reasons } = sameProduct(from, to);
  const out: Shared = { copied: [], supporting: [], conflicts: [], reasons };
  if (verdict !== 'same' && !supports) return out;

  const sold = new Map(to.variants.flatMap((v) => {
    const size = sizeFacts(v.size, v.length);
    return size ? [[size.key, size.length && !v.size.toLowerCase().includes(size.length) ? `${v.size} ${v.length}` : v.size] as const] : [];
  }));
  const bySize = (p: Listing) => {
    const groups = new Map<string, SharedMeasurement[]>();
    for (const m of stated(p)) {
      const key = sizeFacts(m.size)?.key;
      const name = key === undefined ? undefined : sold.get(key);
      if (name !== undefined) groups.set(`${key}|${m.field}`, [...(groups.get(`${key}|${m.field}`) ?? []), withSource(m, p, name)]);
    }
    return groups;
  };
  const theirs = bySize(to);
  for (const [key, mine] of bySize(from)) {
    const all = [...mine, ...(theirs.get(key) ?? [])];
    if (all.some((m) => Math.abs(m.cm - all[0]!.cm) > ROUNDING_CM)) {
      out.conflicts.push({ size: all[0]!.size, field: all[0]!.field, values: all.map(({ cm, originalValue, originalUnit, sourceUrl, store }) => ({ cm, originalValue, originalUnit, sourceUrl, store })) });
    } else if (all.length === mine.length) (verdict === 'same' ? out.copied : out.supporting).push(mine[0]!);
  }
  return out;
}
