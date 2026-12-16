/** Flat garment fields that carry a weight in the score. Order is display order. */
export const SCORED_FIELDS = ['shoulder', 'chest', 'waist', 'hem', 'frontLength', 'sleeveLength', 'sleeveOpening', 'collar'] as const;
/** Fields kept for comparison and notes only. They never change a score. */
export const CONTEXT_FIELDS = ['backLength', 'upperSleeve', 'armhole', 'centerFrontLength', 'sideLength', 'scoopDepth', 'acrossBack'] as const;
export const FIELDS = [...SCORED_FIELDS, ...CONTEXT_FIELDS] as const;

export type ScoredField = (typeof SCORED_FIELDS)[number];
export type Field = (typeof FIELDS)[number];

export const REGIONS = ['shoulders', 'upperBack', 'chest', 'waist', 'hemWidth', 'biceps', 'opening', 'sleeveLength', 'bodyLength', 'collar'] as const;
export type Region = (typeof REGIONS)[number];
/** Minus is tight or short, plus is loose or long. Magnitude 1 slight, 2 clear, 3 severe. */
export type RegionRatings = Partial<Record<Region, number>>;

export type Unit = 'cm' | 'in';
export type Stretch = 'none' | 'low' | 'medium' | 'high' | 'unknown';
export type FabricGroup = 'low' | 'medium';
export type HemType = 'straight' | 'curved' | 'split' | 'unknown';
export type Cut = 'standard' | 'unusual';

/** How the number was taken. */
export type Method = 'flat_rested' | 'flat_retailer' | 'circumference_halved' | 'unstated' | 'stretched';
/** Whether it was taken between the same two points as the owner's own measurements. */
export type Landmark = 'same' | 'similar' | 'unknown' | 'different';
export type Reliability = 'owner_measured' | 'retailer_product' | 'manual' | 'retailer_generic';

export interface Measurement {
  cm: number;
  method: Method;
  landmark: Landmark;
  reliability: Reliability;
}

export interface GarmentInput {
  id: string;
  label: string;
  category: string;
  stretch: Stretch;
  cut: Cut;
  hemType: HemType;
  composition?: string | null;
  measurements: Partial<Record<Field, Measurement>>;
  /** Fields with disagreeing sources that nobody has settled yet. */
  conflicts: Field[];
}

export interface ReferenceGarment extends GarmentInput {
  feedback: RegionRatings;
  overall: number | null;
}

/** The only body number the engine may read. */
export interface BodyReference {
  fullChestCm: number | null;
}

export interface Band {
  min: number;
  max: number;
}
export type BandSet = Record<ScoredField, Band>;

export interface EngineSettings {
  calibratedCategories: string[];
  weights: Record<ScoredField, number>;
  scales: Record<ScoredField, number>;
  bands: Record<FabricGroup, BandSet | null>;
  minCoverage: number;
  goodCoverage: number;
  strongScore: number;
  tryFirstScore: number;
  chestSeriousBelowCm: number;
  shoulderSeriousBelowCm: number;
  similarDistance: number;
  silhouetteWarning: { waistAtLeast: number; hemAtLeast: number } | null;
  feedback: { minItems: number; stepCm: number };
}

export interface EngineContext {
  references: ReferenceGarment[];
  body: BodyReference;
  settings: EngineSettings;
  unit?: Unit;
  /** Wording only. It never moves the score. */
  preferredHem?: HemType;
}

export type Direction = 'below' | 'within' | 'above';

export interface FieldScore {
  field: ScoredField;
  valueCm: number;
  band: Band;
  scale: number;
  weight: number;
  score: number;
  distanceCm: number;
  direction: Direction;
  /** Points this field adds to the normalised score. */
  contribution: number;
  maxContribution: number;
}

export interface GarmentScore {
  fabric: FabricGroup;
  fields: FieldScore[];
  coverage: number;
  /** Null when the number is withheld. */
  score: number | null;
  /** Chest, midsection and hem only. Null unless all three are known. */
  torsoScore: number | null;
  withheldBecause: string[];
}

export type Severity = 'serious' | 'caution' | 'note';
export interface Risk {
  code: string;
  region: Region;
  severity: Severity;
  verified: boolean;
  text: string;
}
export interface Flag {
  code: string;
  severity: 'warning' | 'info';
  text: string;
}

export type Verdict = 'strong' | 'try_first' | 'skip' | 'insufficient';
export type Level = 'high' | 'medium' | 'low';
export interface Graded {
  level: Level;
  reasons: string[];
}

export interface ScenarioResult extends GarmentScore {
  risks: Risk[];
  verdict: Verdict;
  verdictReasons: string[];
}

export interface ShapeMetrics {
  taperPct: number | null;
  hemSpreadCm: number | null;
  waistToHemCm: number | null;
}

export interface FieldDifference {
  field: Field;
  aCm: number | null;
  bCm: number | null;
  diffCm: number | null;
  comparable: boolean;
}

export interface NearestResult {
  id: string;
  label: string;
  distance: number;
  sharedCoverage: number;
  sharedFields: ScoredField[];
  sameFabric: boolean | null;
  claim: 'similar' | 'closest' | 'not_enough_data';
}

export interface SizeEvaluation {
  id: string;
  label: string;
  calibrated: boolean;
  scenarios: ScenarioResult[];
  scenariosDisagree: boolean;
  score: number | null;
  scoreRange: [number, number] | null;
  coverage: number;
  verdict: Verdict;
  verdictReasons: string[];
  silhouette: 'resolved' | 'unresolved';
  evidence: Graded;
  confidence: Graded;
  nominalChestCm: number | null;
  shape: ShapeMetrics;
  flags: Flag[];
  risks: Risk[];
  positives: string[];
  nearest: NearestResult | null;
  missingEvidence: string[];
  compromise: string;
  summary: string;
}
