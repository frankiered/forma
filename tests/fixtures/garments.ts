import example from '../../seed/example-seed.json';
import { defaultSettings } from '@/engine/settings';
import type {
  Band, EngineSettings, Field, GarmentInput, Measurement, ReferenceGarment, RegionRatings, ScoredField, Stretch,
} from '@/engine/types';

// Every number here is synthetic.
export const BODY = { fullChestCm: example.body.values.fullChest };

export function m(cm: number, over: Partial<Measurement> = {}): Measurement {
  return { cm, method: 'flat_rested', landmark: 'same', reliability: 'retailer_product', ...over };
}

export function measures(values: Partial<Record<Field, number>>, over: Partial<Measurement> = {}) {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, m(v, over)])) as GarmentInput['measurements'];
}

export function garment(values: Partial<Record<Field, number>>, over: Partial<GarmentInput> = {}): GarmentInput {
  return {
    id: 'candidate', label: 'Candidate', category: 'tshirt', stretch: 'low', cut: 'standard', hemType: 'straight',
    measurements: measures(values), conflicts: [], ...over,
  };
}

export const REFS: ReferenceGarment[] = example.garments.map((g) => ({
  id: g.seedKey, label: g.name, category: 'tshirt', stretch: g.stretch as Stretch, cut: 'standard',
  hemType: g.hemType as GarmentInput['hemType'],
  measurements: measures(g.measurements, { reliability: 'owner_measured' }), conflicts: [],
  feedback: g.feedback as RegionRatings, overall: g.overall,
}));
export const [ALPHA, BETA, GAMMA] = REFS as [ReferenceGarment, ReferenceGarment, ReferenceGarment];

const band = (b: Record<string, number[]>) =>
  Object.fromEntries(Object.entries(b).map(([k, v]) => [k, { min: v[0], max: v[1] }])) as Record<ScoredField, Band>;

export const SETTINGS: EngineSettings = {
  ...defaultSettings,
  bands: { low: band(example.calibration.bands.low), medium: band(example.calibration.bands.medium) },
  silhouetteWarning: example.calibration.silhouetteWarning,
};
export const CTX = { references: REFS, body: BODY, settings: SETTINGS };

/** Every scored field sits inside the synthetic low stretch bands. */
export const IDEAL_LOW = { shoulder: 43, chest: 51, waist: 46, hem: 46.5, frontLength: 65, sleeveLength: 20.5, sleeveOpening: 18, collar: 21 };
