import { FIELD_LABELS } from './settings';
import {
  SCORED_FIELDS,
  type Band, type Direction, type EngineSettings, type FabricGroup, type Field, type FieldScore, type GarmentInput,
  type GarmentScore, type ScoredField, type Stretch,
} from './types';
import { tidy } from './units';

/** True when a number was taken the same way, between the same points, with no open dispute. */
export function isComparable(g: GarmentInput, field: Field): boolean {
  const m = g.measurements[field];
  return !!m && m.landmark !== 'different' && m.method !== 'stretched' && !g.conflicts.includes(field);
}
export const comparableFields = (g: GarmentInput): ScoredField[] => SCORED_FIELDS.filter((f) => isComparable(g, f));

/** None and low share bands. High and unknown have no single group. */
export function fabricGroup(stretch: Stretch): FabricGroup | null {
  if (stretch === 'none' || stretch === 'low') return 'low';
  return stretch === 'medium' ? 'medium' : null;
}

export function scoreField(valueCm: number, band: Band, scale: number): { score: number; distanceCm: number; direction: Direction } {
  const distanceCm = tidy(Math.max(band.min - valueCm, valueCm - band.max, 0));
  const direction = distanceCm === 0 ? 'within' : valueCm < band.min ? 'below' : 'above';
  return { score: tidy(Math.max(0, 100 - (25 * distanceCm) / scale)), distanceCm, direction };
}

export const coverageOf = (fields: readonly ScoredField[], settings: EngineSettings): number => {
  const total = SCORED_FIELDS.reduce((a, f) => a + settings.weights[f], 0);
  return total === 0 ? 0 : tidy((100 * fields.reduce((a, f) => a + settings.weights[f], 0)) / total);
};

/** Scores the fields that are present. `only` narrows the comparison to fields every size shares. */
export function scoreGarment(g: GarmentInput, fabric: FabricGroup, settings: EngineSettings, only?: readonly ScoredField[]): GarmentScore {
  const bands = settings.bands[fabric];
  const present = comparableFields(g).filter((f) => !only || only.includes(f));
  const observedWeight = present.reduce((a, f) => a + settings.weights[f], 0);
  const coverage = coverageOf(present, settings);
  if (!bands) return { fabric, fields: [], coverage, score: null, torsoScore: null, withheldBecause: ['You have no trial ranges for this kind of fabric yet.'] };

  const fields: FieldScore[] = present.map((field) => {
    const valueCm = g.measurements[field]!.cm;
    const weight = settings.weights[field];
    const result = scoreField(valueCm, bands[field], settings.scales[field]);
    return {
      field, valueCm, band: bands[field], scale: settings.scales[field], weight, ...result,
      contribution: observedWeight ? (weight * result.score) / observedWeight : 0,
      maxContribution: observedWeight ? (100 * weight) / observedWeight : 0,
    };
  });

  const withheldBecause: string[] = [];
  for (const f of ['chest', 'shoulder'] as const) {
    if (!present.includes(f)) withheldBecause.push(`No comparable ${FIELD_LABELS[f].toLowerCase()} width.`);
  }
  if (coverage < settings.minCoverage) {
    withheldBecause.push(`Only ${Math.round(coverage)}% of what the score looks at is known. It needs ${settings.minCoverage}%.`);
  }
  if (present.some((f) => g.measurements[f]!.reliability === 'retailer_generic')) {
    withheldBecause.push('The numbers come from a brand-wide chart, not from this product.');
  }

  const torso = fields.filter((f) => f.field === 'chest' || f.field === 'waist' || f.field === 'hem');
  const torsoWeight = torso.reduce((a, f) => a + f.weight, 0);
  return {
    fabric, fields, coverage, withheldBecause,
    score: withheldBecause.length ? null : tidy(fields.reduce((a, f) => a + f.contribution, 0)),
    torsoScore: torso.length === 3 && torsoWeight ? tidy(torso.reduce((a, f) => a + f.weight * f.score, 0) / torsoWeight) : null,
  };
}

/** Weighted score over whatever is present. Used only to order sizes, never shown as a verdict. */
export function orderingScore(g: GarmentInput, fabric: FabricGroup, settings: EngineSettings, only: readonly ScoredField[]): number | null {
  const { fields } = scoreGarment(g, fabric, settings, only);
  return fields.length ? tidy(fields.reduce((a, f) => a + f.contribution, 0)) : null;
}
