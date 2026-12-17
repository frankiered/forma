import type { EngineSettings, Field, GarmentField, Region, ScoredField } from './types';

export const ENGINE_VERSION = '2.0.0';

/**
 * Starting assumptions, all editable in the app. Personal bands are deliberately absent:
 * they arrive with the private seed or from the settings screen.
 */
export const defaultSettings: EngineSettings = {
  calibratedCategories: ['tshirt'],
  weights: { shoulder: 18, chest: 17, waist: 20, hem: 15, frontLength: 12, sleeveLength: 8, sleeveOpening: 6, collar: 4 },
  scales: { shoulder: 1, chest: 1, waist: 1, hem: 1, frontLength: 1.5, sleeveLength: 1, sleeveOpening: 0.5, collar: 1 },
  bands: { low: null, medium: null },
  minCoverage: 60,
  // Shoulder, chest, midsection and hem together weigh 70. That is enough to say skip.
  goodCoverage: 70,
  strongScore: 85,
  tryFirstScore: 65,
  chestSeriousBelowCm: 2,
  shoulderSeriousBelowCm: 1.5,
  similarDistance: 1,
  silhouetteWarning: null,
  feedback: { minItems: 3, stepCm: 0.5 },
};

export const FIELD_LABELS: Record<Field, string> = {
  shoulder: 'Shoulder',
  chest: 'Chest',
  waist: 'Midsection',
  hem: 'Hem',
  frontLength: 'Front length',
  sleeveLength: 'Sleeve length',
  sleeveOpening: 'Sleeve opening',
  collar: 'Collar',
  backLength: 'Back length',
  upperSleeve: 'Upper sleeve',
  armhole: 'Armhole depth',
  centerFrontLength: 'Center front length',
  sideLength: 'Side length',
  scoopDepth: 'Scoop depth',
  acrossBack: 'Across back',
};

export const PART_LABELS: Record<GarmentField, string> = {
  ...FIELD_LABELS, trouserWaistband: 'Waistband', hip: 'Hip', thigh: 'Thigh', frontRise: 'Front rise', inseam: 'Inseam', legOpening: 'Leg opening', knee: 'Knee', neck: 'Neck', cuff: 'Cuff', lapel: 'Lapel',
};

export const REGION_LABELS: Record<Region, string> = {
  shoulders: 'Shoulders',
  upperBack: 'Upper back',
  chest: 'Chest',
  waist: 'Midsection',
  hemWidth: 'Hem width',
  biceps: 'Biceps',
  opening: 'Sleeve opening',
  sleeveLength: 'Sleeve length',
  bodyLength: 'Body length',
  collar: 'Collar',
};

/** Which felt region speaks to which measured field. Upper back has no measured partner. */
export const FIELD_REGION: Record<ScoredField, Region> = {
  shoulder: 'shoulders',
  chest: 'chest',
  waist: 'waist',
  hem: 'hemWidth',
  frontLength: 'bodyLength',
  sleeveLength: 'sleeveLength',
  sleeveOpening: 'opening',
  collar: 'collar',
};
/** The same for every garment. Nobody is asked how a hip, a thigh or a rise felt. */
export const REGION_OF: Partial<Record<GarmentField, Region>> = { ...FIELD_REGION, backLength: 'bodyLength', neck: 'collar', trouserWaistband: 'waist', inseam: 'bodyLength' };

// Garments other than a tee, and every garment whose numbers were worked out -----------------
/** What each part counts for. Starting assumptions like the weights above: the parts that no tailor can change count most. Tees, polos and knits use the weights in the settings. */
const LEG_WEIGHTS = { trouserWaistband: 35, hip: 22, thigh: 15, frontRise: 10, inseam: 18 } as const;
const WEIGHTS: Record<string, Partial<Record<GarmentField, number>>> = {
  shirt: { shoulder: 20, chest: 22, waist: 13, hem: 6, backLength: 10, sleeveLength: 12, neck: 17 },
  jacket: { shoulder: 25, chest: 27, waist: 14, hem: 6, backLength: 12, sleeveLength: 16 },
  trousers: LEG_WEIGHTS, jeans: LEG_WEIGHTS,
  shorts: { trouserWaistband: 45, hip: 27, thigh: 14, frontRise: 8, inseam: 6 },
};
export const weightsOf = (category: string, settings: EngineSettings): Partial<Record<GarmentField, number>> => WEIGHTS[category] ?? settings.weights;

const LEGS = ['trousers', 'jeans', 'shorts'];
export const isOnLegs = (category: string): boolean => LEGS.includes(category);
/** Where a piece has to fit. Everything else can be altered or lived with. */
export const vitalFields = (category: string): readonly GarmentField[] => (isOnLegs(category) ? ['trouserWaistband', 'hip'] : ['shoulder', 'chest']);

/** How far outside the range, in flat centimeters, a part stops fitting. Too small ends sooner than too large, and a leg can be shortened but not let out. */
export const TOLERANCE: Partial<Record<GarmentField, { below: number; above: number }>> = {
  shoulder: { below: 1.25, above: 2 }, chest: { below: 1.5, above: 2.25 }, waist: { below: 2, above: 3 }, hem: { below: 2, above: 3 }, frontLength: { below: 2.5, above: 3 }, backLength: { below: 2.5, above: 3 },
  sleeveLength: { below: 2, above: 2.5 }, sleeveOpening: { below: 0.75, above: 1.25 }, collar: { below: 1, above: 1.5 }, neck: { below: 0.5, above: 1.5 },
  trouserWaistband: { below: 1, above: 1.5 }, hip: { below: 1.5, above: 3 }, thigh: { below: 1.5, above: 3 }, frontRise: { below: 2.5, above: 3 }, inseam: { below: 2, above: 4 },
};
