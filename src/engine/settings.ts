import type { EngineSettings, Field, Region, ScoredField } from './types';

export const ENGINE_VERSION = '1.0.0';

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
