import type { CategoryId } from '@/domain/categories';

/**
 * ASSUMPTIONS. Nothing in this file was measured or read anywhere, but for `INSEAM_ROOM`, which says so. These are starting points with a wide error, kept apart so that nobody takes them for data.
 * `scripts/build-sizing.mts` moves every one of them toward what the samples show, the further the more pieces there are, and writes down how many that was.
 * A number that no sample has touched has `pieces: 0` in `model.generated.ts`, and keeps this error.
 */

/** The body that `at` belongs to: a chest of 100 cm, or a trouser waist of 84 cm. */
export const REFERENCE = { chest: 100, waist: 84 } as const;

/** `at`: cm, flat, on a regular cut for the reference body. `per`: cm more for each cm of chest or waist. `sure`: how far off `at` may be. `brand` and `piece`: how far one brand is from the next, and one piece from the next of the same brand. */
export interface Assumed { at: number; per: number; sure: number; brand: number; piece: number }
const line = (at: number, per: number, sure: number, brand: number, piece: number): Assumed => ({ at, per, sure, brand, piece });

const TEE = {
  shoulder: line(46, 0.3, 2, 1.8, 1.5), chest: line(54, 0.48, 2, 2, 1.8), waist: line(53, 0.48, 2.5, 2.2, 2), hem: line(53, 0.48, 2.5, 2.2, 2),
  frontLength: line(71, 0.28, 2, 2, 1.5), backLength: line(69.5, 0.28, 2, 2, 1.5), sleeveLength: line(21.5, 0.15, 2, 1.5, 1.5), sleeveOpening: line(18, 0.14, 2, 1.5, 1.2), collar: line(18, 0.06, 2, 1.2, 0.8), upperSleeve: line(20, 0.16, 2, 1.6, 1.3),
};
const LONG_LEGS = {
  trouserWaistband: line(43.5, 0.49, 2, 1.6, 1.2), hip: line(53.5, 0.45, 2.5, 2, 1.8), thigh: line(31, 0.26, 2.5, 1.8, 1.6), frontRise: line(29, 0.1, 2.5, 2, 1.5),
  inseam: line(79, 0.02, 3, 2.5, 2.5), outseam: line(107, 0.1, 3, 2.5, 2.5), legOpening: line(20, 0.08, 2.5, 1.6, 1.5),
};
export const ASSUMED: Record<CategoryId, Record<string, Assumed>> = {
  tshirt: TEE,
  polo: { ...TEE, frontLength: line(71, 0.28, 2, 2, 1.5), collar: line(17.5, 0.06, 2.5, 1.5, 1) },
  shirt: {
    shoulder: line(46.5, 0.3, 2, 1.5, 1.4), chest: line(57, 0.48, 2.5, 2.2, 2), waist: line(55, 0.48, 3, 2.5, 2.2), hem: line(56, 0.48, 3, 2.5, 2.2), frontLength: line(76, 0.28, 3, 2.2, 1.8), backLength: line(76, 0.28, 3, 2.2, 1.8),
    sleeveLength: line(24, 0.15, 2.5, 1.8, 1.5), upperSleeve: line(20.5, 0.16, 2, 1.6, 1.3), neck: line(40.5, 0.33, 1, 0.8, 0.6), cuff: line(12, 0.05, 1.2, 0.8, 0.6),
  },
  knitwear: {
    shoulder: line(46, 0.3, 2.5, 2, 2), chest: line(55, 0.48, 2.5, 2.2, 2), waist: line(53, 0.48, 3, 2.5, 2.2), hem: line(48, 0.48, 4, 3, 2.5), frontLength: line(68, 0.28, 2.5, 2, 1.8), backLength: line(67, 0.28, 2.5, 2, 1.8),
    sleeveLength: line(23, 0.15, 3, 2, 2), upperSleeve: line(19, 0.16, 2.5, 1.8, 1.5),
  },
  jacket: {
    shoulder: line(48, 0.3, 2.5, 2, 1.8), chest: line(59, 0.48, 3, 2.5, 2.2), waist: line(57, 0.48, 3.5, 3, 2.5), hem: line(57, 0.48, 4, 3, 3), frontLength: line(70, 0.25, 4, 3, 3), backLength: line(69, 0.25, 4, 3, 3),
    sleeveLength: line(24, 0.15, 4, 1.8, 1.5),
  },
  trousers: LONG_LEGS,
  jeans: { ...LONG_LEGS, knee: line(22, 0.16, 2.5, 1.6, 1.5) },
  shorts: { ...LONG_LEGS, thigh: line(32, 0.27, 3, 2, 1.8), inseam: line(20, 0.03, 5, 3, 3.5), outseam: line(50, 0.13, 6, 3, 3.5), legOpening: line(30, 0.2, 3, 2, 2) },
};

/**
 * What a cut or a kind adds to a regular one, in cm, as `[most likely, how far off that may be]`.
 * `runsSmall` and `runsLarge` are one size step, for `take a size up` and `take a size down`.
 * `skinny` to `oversized` come from the store's words, the rest from the name and the label. `lettered` is S, M and L on trousers, where a number is usual.
 */
type Add = Record<string, [number, number]>;
export const FACTORS = ['skinny', 'slim', 'relaxed', 'oversized', 'unsaid', 'cropped', 'long', 'coat', 'blazer', 'layer', 'elastic', 'wide', 'tapered', 'lettered', 'eu', 'us', 'neck', 'used', 'runsSmall', 'runsLarge'] as const;
export type Factor = (typeof FACTORS)[number];
const width = (n: number): Add => ({ skinny: [-3.5 * n, 2 * n], slim: [-2 * n, 1.2 * n], relaxed: [3.5 * n, 1.8 * n], oversized: [6 * n, 2.5 * n], layer: [2.5 * n, 2 * n], blazer: [-2 * n, 2 * n], coat: [1 * n, 2 * n], used: [0, 2 * n], runsSmall: [-3 * n, 1.8 * n], runsLarge: [3 * n, 1.8 * n] });
const height = (cropped: number): Add => ({ slim: [0, 1], relaxed: [0, 1.5], oversized: [0.5, 2], cropped: [cropped, 3], blazer: [4, 3], coat: [27, 12], layer: [-0.5, 2], used: [0, 2] });
export const ADDS: Record<string, Add> = {
  chest: width(1), waist: width(1.1), hem: width(1),
  shoulder: { skinny: [-1.2, 1.5], slim: [-0.7, 1], relaxed: [2, 1.8], oversized: [6, 3.5], blazer: [-1.5, 1.5], coat: [0, 1.5], layer: [1, 2], used: [0, 1.5], runsSmall: [-1.5, 1.2], runsLarge: [1.5, 1.2] },
  upperSleeve: width(0.45), sleeveOpening: { ...width(0.35), long: [-8.5, 2] }, collar: {}, neck: {}, cuff: width(0.15),
  frontLength: height(-7), backLength: height(-7),
  sleeveLength: { long: [40, 5], oversized: [0.5, 2.5], slim: [0, 1], relaxed: [0, 1.5], coat: [1, 2], used: [0, 2] },
  trouserWaistband: { runsSmall: [-1.8, 1.2], runsLarge: [1.8, 1.2], elastic: [-2, 2], lettered: [-2, 2.5], slim: [0, 0.8], relaxed: [0, 1], used: [0, 1.5] },
  hip: { ...width(0.75), elastic: [0, 2], wide: [1, 2] },
  thigh: { runsSmall: [-0.9, 1], runsLarge: [0.9, 1], skinny: [-4, 2], slim: [-2, 1.2], relaxed: [2.2, 1.5], oversized: [4, 2.5], wide: [2, 2], elastic: [0, 1.5], used: [0, 1.5] },
  knee: { skinny: [-4, 2], slim: [-2, 1.2], relaxed: [1.8, 1.5], oversized: [4, 2.5], wide: [4, 2.5], tapered: [-0.5, 1.2] },
  legOpening: { skinny: [-4, 2], slim: [-1.8, 1.2], relaxed: [1.5, 1.5], oversized: [3, 2.5], wide: [4.5, 2.5], tapered: [-1.5, 1.2], elastic: [-2, 3] },
  frontRise: { skinny: [-2, 2], slim: [-1, 1.2], relaxed: [1.5, 1.5], oversized: [2, 2], wide: [1.5, 2] },
  inseam: { cropped: [-8, 4], elastic: [-2, 3] }, outseam: { cropped: [-8, 4], elastic: [-2, 3] },
};
/** A factor that the table above does not name for a field adds nothing, give or take this. */
export const OTHERWISE: [number, number] = [0, 1];

/** How two measurements of one garment go together, from -1 to 1: a piece with a wide chest has a wide hem too. Pairs that are not named go together a little. */
export const TOGETHER: [string, string, number][] = [
  ['chest', 'waist', 0.85], ['chest', 'hem', 0.75], ['waist', 'hem', 0.85], ['chest', 'shoulder', 0.6], ['chest', 'upperSleeve', 0.55], ['shoulder', 'sleeveLength', -0.35], ['frontLength', 'backLength', 0.85], ['sleeveOpening', 'upperSleeve', 0.6],
  ['trouserWaistband', 'hip', 0.5], ['hip', 'thigh', 0.7], ['thigh', 'knee', 0.7], ['knee', 'legOpening', 0.75], ['thigh', 'legOpening', 0.55], ['hip', 'frontRise', 0.4], ['inseam', 'outseam', 0.85], ['frontRise', 'outseam', 0.4], ['thigh', 'frontRise', 0.4], ['shoulder', 'waist', 0.5], ['shoulder', 'hem', 0.45],
];
export const A_LITTLE = 0.15;
/** Models that are wide without saying so, by brand. Told by whoever read the charts of the brand. */
export const WIDE_MODELS: Record<string, RegExp> = { carharttwip: /\b(?:payson|ruben)\b/i };

/** Chest and trouser waist that a letter is cut for, where no chart has said it. */
export const ASSUMED_LETTERS: Record<'chest' | 'waist', Record<string, number>> = {
  chest: { '3XS': 76, '2XS': 82, XS: 88, S: 94, M: 100, L: 106, XL: 113, '2XL': 121, '3XL': 129, '4XL': 137, '5XL': 145, '6XL': 153, '7XL': 161 },
  waist: { '3XS': 62, '2XS': 67, XS: 72, S: 78, M: 84, L: 91, XL: 98, '2XL': 106, '3XL': 114, '4XL': 122, '5XL': 130, '6XL': 138, '7XL': 146 },
};
/** How far one brand's M is from the next one's, around the body. */
export const LETTER_SD = 3.5;
/** A piece with no readable size could be any of them. */
export const ANY_SIZE_SD = 9;

/** What a tape, or whoever wrote the number down, can be off by. */
export const TAPE = { same: 0.6, similar: 0.8, unknown: 1.3, different: 3 } as const;
/** Number not stated how it was taken, or typed in by hand. */
export const TAPE_DOUBT = 1.4;
/** A brand's published garment chart against the middle of the pieces it is about. */
export const CHART_SD = 0.8;
/** A shop's copy of a brand's size chart, read from one piece and used for all of them, around the body. */
export const SHOP_CHART_SD = 2;
/** The same copy for a piece at another store. */
export const COPIED_CHART_SD = 3;
/** Measured and not assumed: the side of the leg less the front rise, and this, is the inseam. From 94 trousers of one brand, where it was 1.4 cm off. */
export const INSEAM_ROOM = 1.7;
/** A long or short length of the same size: the sleeve, the body, and the inseam of trousers. */
export const LENGTHS: Record<'short' | 'long' | 'tall', { sleeve: number; body: number; inseam: number; sd: number }> = {
  short: { sleeve: -2.5, body: -3, inseam: -5, sd: 1 }, long: { sleeve: 2.5, body: 3, inseam: 5, sd: 1 }, tall: { sleeve: 3.5, body: 5, inseam: 5, sd: 1.2 },
};
