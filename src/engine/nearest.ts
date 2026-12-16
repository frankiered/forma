import { comparableFields, coverageOf, fabricGroup, isComparable } from './score';
import { FIELDS, type EngineSettings, type FieldDifference, type GarmentInput, type NearestResult, type ReferenceGarment } from './types';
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

/** Closest owned tee by weighted, scaled absolute difference over the fields both have. */
export function nearestReference(g: GarmentInput, references: ReferenceGarment[], settings: EngineSettings): NearestResult | null {
  const mine = comparableFields(g);
  const group = fabricGroup(g.stretch);
  const candidates = references
    .filter((r) => r.id !== g.id && r.category === g.category)
    .map((r) => {
      const shared = mine.filter((f) => isComparable(r, f));
      const weight = shared.reduce((a, f) => a + settings.weights[f], 0);
      const total = shared.reduce((a, f) => a + (settings.weights[f] * Math.abs(g.measurements[f]!.cm - r.measurements[f]!.cm)) / settings.scales[f], 0);
      return { r, shared, distance: weight ? tidy(total / weight) : Infinity };
    })
    .filter((c) => Number.isFinite(c.distance))
    .sort((a, b) => a.distance - b.distance);
  const best = candidates[0];
  if (!best) return null;

  const sharedCoverage = coverageOf(best.shared, settings);
  const enough = sharedCoverage >= settings.minCoverage && best.shared.includes('chest') && best.shared.includes('shoulder');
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
