import { FIELD_LABELS, FIELD_REGION, REGION_OF } from './settings';
import { REGIONS, SCORED_FIELDS, type Band, type EngineSettings, type FabricGroup, type Region, type RegionRatings, type ScoredField, type SizeEvaluation } from './types';
import { tidy } from './units';

export interface FeedbackObservation {
  itemId: string;
  label: string;
  fabric: FabricGroup;
  /** Seed tees already shaped the bands, so they cannot confirm or correct them. */
  isSeed: boolean;
  loggedAt: string;
  valuesCm: Partial<Record<ScoredField, number>>;
  ratings: RegionRatings;
}

export interface BandSuggestion {
  id: string;
  field: ScoredField;
  region: Region;
  fabric: FabricGroup;
  before: Band;
  after: Band;
  itemIds: string[];
  reason: string;
}

/** Evidence that already moved a range. It is spent, and cannot move the same range again. */
export type SpentEvidence = Pick<BandSuggestion, 'fabric' | 'field' | 'itemIds'>;

/** Proposes band changes from repeated, consistent wear on different tees. Nothing is applied here. */
export function suggestBandChanges(observations: FeedbackObservation[], settings: EngineSettings, spent: SpentEvidence[] = []): BandSuggestion[] {
  const { minItems, stepCm } = settings.feedback;
  // The newest rating of each part of each tee. An entry that skips a part leaves the earlier rating standing.
  const latest = new Map<string, FeedbackObservation>();
  for (const o of observations) {
    if (o.isSeed) continue;
    for (const region of REGIONS.filter((r) => o.ratings[r] !== undefined)) {
      const key = `${region}/${o.itemId}`;
      const previous = latest.get(key);
      if (!previous || o.loggedAt >= previous.loggedAt) latest.set(key, o);
    }
  }

  const out: BandSuggestion[] = [];
  for (const fabric of ['low', 'medium'] as const) {
    const bands = settings.bands[fabric];
    if (!bands) continue;
    for (const field of SCORED_FIELDS) {
      const region = FIELD_REGION[field];
      const band = bands[field];
      const used = new Set(spent.filter((s) => s.fabric === fabric && s.field === field).flatMap((s) => s.itemIds));
      const rated = [...latest].filter(([key]) => key.startsWith(`${region}/`)).map(([, o]) => o)
        .filter((o) => o.fabric === fabric && o.valuesCm[field] !== undefined && !used.has(o.itemId))
        .map((o) => ({ o, cm: o.valuesCm[field]!, rating: o.ratings[region]! }));
      const inside = rated.filter((r) => r.cm >= band.min && r.cm <= band.max);
      const push = (group: typeof rated, after: Band, reason: string) =>
        out.push({
          id: `${fabric}.${field}.${after.min}-${after.max}`, field, region, fabric, before: band,
          after: { min: tidy(after.min), max: tidy(after.max) }, itemIds: group.map((r) => r.o.itemId), reason,
        });
      const name = FIELD_LABELS[field].toLowerCase();
      const cloth = fabric === 'low' ? 'low stretch' : 'medium stretch';

      if (inside.length >= minItems && inside.every((r) => r.rating <= -1)) {
        push(inside, { min: band.min + stepCm, max: band.max + stepCm }, `${inside.length} ${cloth} tees inside the ${name} range all felt tight or short.`);
      } else if (inside.length >= minItems && inside.every((r) => r.rating >= 1)) {
        push(inside, { min: band.min - stepCm, max: band.max - stepCm }, `${inside.length} ${cloth} tees inside the ${name} range all felt loose or long.`);
      } else {
        const above = rated.filter((r) => r.cm > band.max);
        const below = rated.filter((r) => r.cm < band.min);
        if (above.length >= minItems && above.every((r) => r.rating === 0)) push(above, { min: band.min, max: band.max + stepCm }, `${above.length} ${cloth} tees above the ${name} range all felt right.`);
        if (below.length >= minItems && below.every((r) => r.rating === 0)) push(below, { min: band.min - stepCm, max: band.max }, `${below.length} ${cloth} tees below the ${name} range all felt right.`);
      }
    }
  }
  return out;
}

export function applySuggestion(settings: EngineSettings, s: BandSuggestion): EngineSettings {
  const bands = settings.bands[s.fabric];
  if (!bands) return settings;
  return { ...settings, bands: { ...settings.bands, [s.fabric]: { ...bands, [s.field]: { ...s.after } } } };
}

export type Feel = 'tight' | 'fine' | 'loose';
export interface RegionReview {
  region: Region;
  predicted: Feel;
  actual: Feel;
  agrees: boolean;
}

/** Sets what the numbers implied beside what was felt, for regions that have both. A prediction from before version 2 has only its scenarios. */
export function reviewPrediction(e: SizeEvaluation, ratings: RegionRatings): RegionReview[] {
  const scenario = e.scenarios.find((s) => s.verdict === e.verdict) ?? e.scenarios[0];
  const judged = (e as Partial<SizeEvaluation>).judged ?? [];
  return REGIONS.flatMap((region) => {
    const field = scenario?.fields.find((f) => FIELD_REGION[f.field] === region) ?? judged.find((f) => REGION_OF[f.field] === region);
    const rating = ratings[region];
    if (!field || rating === undefined) return [];
    const predicted: Feel = field.direction === 'below' ? 'tight' : field.direction === 'above' ? 'loose' : 'fine';
    const actual: Feel = rating < 0 ? 'tight' : rating > 0 ? 'loose' : 'fine';
    return [{ region, predicted, actual, agrees: predicted === actual }];
  });
}
