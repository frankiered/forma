import type { Expected, FitWord, Guess } from '@/sizing/types';

/** Flat garment fields that carry a weight in the score of a tee. Order is display order. */
export const SCORED_FIELDS = ['shoulder', 'chest', 'waist', 'hem', 'frontLength', 'sleeveLength', 'sleeveOpening', 'collar'] as const;
/** Fields kept for comparison and notes only. They never change a score. */
export const CONTEXT_FIELDS = ['backLength', 'upperSleeve', 'armhole', 'centerFrontLength', 'sideLength', 'scoopDepth', 'acrossBack'] as const;
export const FIELDS = [...SCORED_FIELDS, ...CONTEXT_FIELDS] as const;

export type ScoredField = (typeof SCORED_FIELDS)[number];
export type Field = (typeof FIELDS)[number];

/** What garments other than a tee are measured at. They never stand in the score of a tee. */
export const OTHER_FIELDS = ['trouserWaistband', 'hip', 'thigh', 'frontRise', 'inseam', 'legOpening', 'knee', 'neck', 'cuff', 'lapel'] as const;
export const GARMENT_FIELDS = [...FIELDS, ...OTHER_FIELDS] as const;
export type GarmentField = (typeof GARMENT_FIELDS)[number];
export const isGarmentField = (key: string): key is GarmentField => (GARMENT_FIELDS as readonly string[]).includes(key);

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

export type JacketKind = 'coat' | 'blazer';
export interface GarmentInput {
  id: string;
  label: string;
  category: string;
  stretch: Stretch;
  cut: Cut;
  hemType: HemType;
  composition?: string | null;
  /** Numbers that were taken from this piece. They win over anything in `expected`. */
  measurements: Partial<Record<GarmentField, Measurement>>;
  /** Fields with disagreeing sources that nobody has settled yet. */
  conflicts: GarmentField[];
  /** What was worked out for this size where nobody measured it. */
  expected?: Expected;
  /** How it is cut, in its own words. A slim shirt has less room on purpose, and an oversized one more. */
  fit?: FitWord | null;
  /** True where the name says so. A sleeve that was measured or worked out says it as well. */
  longSleeve?: boolean;
  /** A coat or a blazer, where the name says so. Each has its own room, and a coat is as long as it is. */
  kind?: JacketKind | null;
  /** Its waistband is pulled together by a cord or elastic, where the name says so. */
  drawn?: boolean;
  /** What the store says: 1 to take a size larger, -1 a size smaller. The numbers in `expected` already count it, so here it is only said. */
  advice?: -1 | 0 | 1 | null;
  /** The stretch its fabric points to while `stretch` is unknown. It weighs the two fabrics and never makes a strong match. */
  likelyStretch?: Stretch | null;
}

export interface ReferenceGarment extends GarmentInput {
  feedback: RegionRatings;
  overall: number | null;
}

/** The body as it is stored, each name with `Cm` behind it. All the way around where the part is round. Anything may be missing. */
export interface BodyReference {
  fullChestCm: number | null;
  upperChestCm?: number | null;
  naturalWaistCm?: number | null;
  navelCm?: number | null;
  trouserWaistCm?: number | null;
  highHipCm?: number | null;
  seatCm?: number | null;
  neckCm?: number | null;
  shoulderWidthAnatomicalCm?: number | null;
  /** From the center of the back over the shoulder to the wrist. */
  sleeveCm?: number | null;
  inseamCm?: number | null;
  thighCm?: number | null;
  heightCm?: number | null;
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
  /** The letter the person usually takes in tops. It stands in for a body that nobody measured, and settles a tie. */
  usualSize?: string;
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
  /** Never true for a number that was worked out. */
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

/** What an answer rests on, best first: enough numbers from the piece itself, some of them, a size chart, or no more than the label. */
export type Basis = 'measured' | 'partly_measured' | 'size_chart' | 'label';

/** Where it is known from what fits this person, best first. */
export type TargetFrom = 'trial_ranges' | 'wardrobe' | 'tees' | 'body' | 'usual_size';
/** The range that should fit this person, and how far off its two ends may be. */
export interface Target extends Band {
  sd: number;
  from: TargetFrom;
  /** How much of the upper end is only there because the piece is cut wide on purpose. */
  forLookCm?: number;
}
/** One part of the garment held against the person. */
export interface JudgedField {
  field: GarmentField;
  cm: number;
  sd: number;
  from: 'measured' | Guess['from'];
  /** In a few words where an estimate comes from. Empty for a number from the piece. */
  why: string;
  target: Target;
  direction: Direction;
  distanceCm: number;
  /** From 0 to 1. The three together are 1. */
  fits: number;
  tooSmall: number;
  tooLarge: number;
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
  sharedFields: GarmentField[];
  sameFabric: boolean | null;
  claim: 'similar' | 'closest' | 'not_enough_data';
}

export interface SizeEvaluation {
  id: string;
  label: string;
  /** Held against the person's own trial ranges. Every other answer is held against `targetFrom`. */
  calibrated: boolean;
  /** Null together with `likelihood`, when there is no answer. */
  basis: Basis | null;
  /** The chance that this size fits, from 0 to 1. */
  likelihood: number | null;
  /** Every part that could be held against the person, the measured and the estimated ones. */
  judged: JudgedField[];
  targetFrom: TargetFrom | null;
  scenarios: ScenarioResult[];
  scenariosDisagree: boolean;
  score: number | null;
  scoreRange: [number, number] | null;
  /** How much of what matters was measured on this piece, from 0 to 100. */
  coverage: number;
  /** The same with the estimates. */
  known: number;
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
