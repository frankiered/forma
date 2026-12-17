import { fabricGroup, isComparable, isLongSleeved } from './score';
import { vitalFields, weightsOf } from './settings';
import { FIELDS, type EngineSettings, type FieldDifference, type GarmentField, type GarmentInput, type NearestResult, type ReferenceGarment } from './types';
import { tidy } from './units';

/** Flat difference per field, a minus b. Unknown or differently measured pairs stay null. */
export function differences(a: GarmentInput, b: GarmentInput): FieldDifference[] {
  return FIELDS.filter((f) => a.measurements[f] || b.measurements[f]).map((field) => {
    const comparable = isComparable(a, field) && isComparable(b, field);
    const aCm = a.measurements[field]?.cm ?? null;
    const bCm = b.measurements[field]?.cm ?? null;
    return { field, aCm, bCm, comparable, diffCm: comparable ? tidy(aCm! - bCm!) : null };
  });
}

/** Closest owned piece of the same kind by weighted, scaled absolute difference over the fields both have. Estimates are no part of it, and a long sleeve is not held against a short one. */
export function nearestReference(g: GarmentInput, references: ReferenceGarment[], settings: EngineSettings): NearestResult | null {
  const weights = Object.entries(weightsOf(g.category, settings)) as [GarmentField, number][];
  const mine = weights.filter(([f]) => isComparable(g, f));
  const long = isLongSleeved(g);
  if (!mine.length || !references.length) return null;
  const all = weights.reduce((a, [, w]) => a + w, 0);
  const scales: Partial<Record<GarmentField, number>> = settings.scales;
  const group = fabricGroup(g.stretch);
  const candidates = references
    .filter((r) => r.id !== g.id && r.category === g.category)
    .map((r) => {
      const shared = mine.filter(([f]) => isComparable(r, f) && ((f !== 'sleeveLength' && f !== 'sleeveOpening') || isLongSleeved(r) === long));
      const weight = shared.reduce((a, [, w]) => a + w, 0);
      const total = shared.reduce((a, [f, w]) => a + (w * Math.abs(g.measurements[f]!.cm - r.measurements[f]!.cm)) / (scales[f] ?? 1), 0);
      return { r, shared: shared.map(([f]) => f), weight, distance: weight ? tidy(total / weight) : Infinity };
    })
    .filter((c) => Number.isFinite(c.distance))
    .sort((a, b) => a.distance - b.distance);
  const best = candidates[0];
  if (!best) return null;

  const sharedCoverage = tidy((100 * best.weight) / all);
  const enough = sharedCoverage >= settings.minCoverage && vitalFields(g.category).every((f) => best.shared.includes(f) || (f === 'shoulder' && g.cut === 'unusual'));
  return {
    id: best.r.id,
    label: best.r.label,
    distance: best.distance,
    sharedCoverage,
    sharedFields: best.shared,
    sameFabric: group === null ? null : fabricGroup(best.r.stretch) === group,
    claim: !enough ? 'not_enough_data' : best.distance <= settings.similarDistance ? 'similar' : 'closest',
  };
}
