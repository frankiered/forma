import type { BodyPart, FitWord } from '@/sizing/types';
import type { BodyReference, GarmentField, JacketKind } from './types';

/**
 * How much room clothes usually have, so that a piece can be held against a body.
 * Read on 2026-12-17 from the stores' own lists: 577 pieces with a garment chart from nine stores, most of them Massimo Dutti, beside the body charts of Everlane, Sunspel, Shopbop, James Perse, Vince, Zegna and Orlebar Brown.
 * A medium is cut for a chest of 99.5 cm, a waist of 84, a hip of 103 and a neck of 39 (the middle of those body charts). `M` below is the middle of the pieces in that size.
 * A line that says `assumed` has no chart behind it, and its error is larger for that.
 */
export interface Room {
  of: BodyPart;
  /** How much of that part it follows. A flat width goes around half the body. */
  share: number;
  /** Centimeters on top, from the least to the most that is still usual. */
  add: [number, number];
  /** Two thirds of people want a range that is nearer than this. */
  sd: number;
}
/** A long sleeve and a short one are two things, though both are measured as `sleeveLength`. */
export type RoomField = GarmentField | 'longSleeve';
export type Rooms = Partial<Record<RoomField, Room[]>>;

const of = (part: BodyPart, share: number, add: [number, number], sd: number): Room => ({ of: part, share, add, sd });

const TEE: Rooms = {
  // M 53 flat over 8 stores, half of them between 52 and 54.5. 55 over 121 brands, with the boxy ones.
  chest: [of('chest', 0.5, [1.5, 5.5], 1.4)],
  // M 45 in the same 8 stores and 47 over 22 brands, and 2 cm more for each size, which is 0.3 of the chest. The seam of a set-in sleeve sits at the end of the shoulder bone (assumed).
  shoulder: [of('chest', 0.3, [14, 17], 1.5), of('shoulder', 1, [-2, 1], 2)],
  // No store gives it. Assumed: a little narrower than the chest, or that much room around the waist.
  waist: [of('chest', 0.5, [-0.5, 3.5], 2), of('waist', 0.5, [4.5, 9.5], 2.5)],
  hem: [of('chest', 0.5, [0, 4], 2), of('hip', 0.5, [-0.5, 4], 2)],
  // M 69 to 70.5 from the shoulder and 70 at the back. That a medium is 178 cm tall is assumed, here and in every other length.
  frontLength: [of('height', 0.39, [-1.5, 2.5], 2)],
  backLength: [of('height', 0.39, [-1.5, 2.5], 2)],
  // M 23.5 short, from 21 to 25 by store. The few long ones have 61 to 65.
  sleeveLength: [of('height', 0.13, [-2, 2], 1.5)],
  longSleeve: [of('height', 0.355, [-1.5, 2], 1.8), of('sleeve', 1, [-24, -21], 1.8)],
};
const LEGS: Rooms = {
  // A 33 is for a waist of 84 in the body charts, and is 44.5 flat over 125 brands of trousers and 123 of jeans.
  trouserWaistband: [of('trouserWaist', 0.5, [0.8, 3.2], 0.8)],
  // 56 for a waist of 84 over 16 brands, which is a hip of 101 by the same charts.
  hip: [of('hip', 0.5, [2, 6.5], 1.5)],
  // 35 over 18 brands, from 31.5 at Massimo Dutti to 38 at Our Legacy. Assumed for a thigh from the tape: at least a centimeter, as at the waist.
  thigh: [of('hip', 0.3, [0.5, 7], 1.5), of('thigh', 0.5, [1, 7], 1.5)],
  // 30 over 58 brands, and half a centimeter more for each size.
  frontRise: [of('hip', 0.29, [-2, 2.5], 2)],
  // One length for every size, 78 to 81. The share of the height is assumed.
  inseam: [of('inseam', 1, [-3, 1], 1), of('height', 0.44, [-2, 2], 2.5)],
};

/**
 * A chest range ends where a regular cut ends at many brands, and begins where the slimmer ones begin, so that the size a brand cuts for someone is never called too tight.
 * The beginnings come from 211 measured pieces whose brand also says which body each size is for, one figure for each brand: the width less half the chest.
 * Half of the brands give 3.5 to 7 cm in a shirt (11 brands), 2 to 4 in a polo (6), 0.5 to 2.5 in a tee (8), 6 to 11 in a jacket (12) and 4.5 to 10.5 in a knit (9).
 * Shoulders, waist and hem begin lower with it. They are mostly worked out from the chest, so they would otherwise count the same centimeter twice.
 */
export const USUAL_ROOM: Record<string, Rooms> = {
  tshirt: TEE,
  // M 54 in the chest, 44 in the shoulder, 67 long, sleeve 24.5. Over 24 brands 55.5 in the chest, over 9 of them 46 in the shoulder.
  polo: {
    ...TEE, chest: [of('chest', 0.5, [2, 6], 1.4)], shoulder: [of('chest', 0.3, [13, 16.5], 1.5), of('shoulder', 1, [-3, 0.5], 2)],
    waist: [of('chest', 0.5, [-0.5, 4], 2), of('waist', 0.5, [4.5, 10], 2.5)], hem: [of('chest', 0.5, [0, 4.5], 2), of('hip', 0.5, [-0.5, 4.5], 2)],
  },
  shirt: {
    // M 58 regular and 56 slim, 58.5 over 65 brands. A collar of 39 has 54.5 on a chest of 96.5 (Zegna's chart).
    chest: [of('chest', 0.5, [4, 9.5], 1.6)],
    // 48.5 over 38 brands.
    shoulder: [of('chest', 0.3, [15, 19], 1.5), of('shoulder', 1, [-1, 2.5], 2)],
    waist: [of('chest', 0.5, [-0.5, 5], 2.2), of('waist', 0.5, [4.5, 11], 2.5)],
    // 58 over 3 brands. No more is known, so the range is wide.
    hem: [of('chest', 0.5, [4, 10], 2.5), of('hip', 0.5, [2.5, 9], 2.5)],
    // M 74 to 76.
    backLength: [of('height', 0.42, [-2, 2], 2)],
    // M 65, and 63.5 over 51 brands. Assumed for an arm from the tape: 1 to 3 cm past the wrist, less half the shoulder.
    longSleeve: [of('height', 0.36, [-1.5, 1.5], 1.5), of('sleeve', 1, [-23, -20.5], 1.5)],
    sleeveLength: [of('height', 0.14, [-2.5, 2.5], 2)],
    // A collar of 39 is for a neck of 38 to 39 (Zegna). With a finger of room it buttons well.
    neck: [of('neck', 1, [0.5, 2], 0.5)],
  },
  knitwear: {
    // M 55, from 52 at Everlane to 57 at NN07, and 58 over 87 brands.
    chest: [of('chest', 0.5, [3.5, 8.5], 1.6)],
    // M 46, and 49 over 54 brands, many of them with a low shoulder. A set-in one has 41 to 45 (Everlane, Sunspel, Massimo Dutti), so the range starts there.
    shoulder: [of('chest', 0.3, [12, 21], 1.8), of('shoulder', 1, [-3, 4.5], 2)],
    // Few pages give these two: 49.5 and 46 in M. A ribbed hem lies narrow and gives way, so its range is wide (assumed).
    waist: [of('chest', 0.5, [-3.5, 2.5], 2.2), of('waist', 0.5, [1.5, 8.5], 2.5)],
    hem: [of('chest', 0.5, [-8.5, 0], 2.5), of('hip', 0.5, [-10, -1], 2.5)],
    // M 67 to 68.5.
    frontLength: [of('height', 0.38, [-2, 2], 2)], backLength: [of('height', 0.38, [-2, 2], 2)],
    // M 60 to 62, on a shoulder that is a little wider than that of a shirt.
    longSleeve: [of('height', 0.342, [-2, 2], 1.8), of('sleeve', 1, [-25, -22], 1.8)], sleeveLength: [of('height', 0.13, [-2, 2.5], 2)],
  },
  jacket: {
    // M 60.5, half of them between 59.5 and 62.5. Most are outerwear. A blazer has less, so the range starts low.
    chest: [of('chest', 0.5, [5.5, 12], 1.8)],
    // M 50 from 48 to 52.
    shoulder: [of('chest', 0.3, [16.5, 21], 1.8), of('shoulder', 1, [0, 4.5], 2.2)],
    waist: [of('chest', 0.5, [2, 10], 2.5), of('waist', 0.5, [7, 16], 2.5)],
    hem: [of('chest', 0.5, [3, 11], 2.5), of('hip', 0.5, [1, 9], 2.5)],
    // M 67, from 65 for a blouson to 71 and more.
    backLength: [of('height', 0.385, [-4, 5], 3)],
    // M 64.
    longSleeve: [of('height', 0.36, [-1.5, 2], 1.6), of('sleeve', 1, [-25, -21.5], 1.8)],
  },
  trousers: LEGS,
  // 54.5 at the hip over 10 brands and 34 at the thigh over 14, from 28.5 at Massimo Dutti to 35 at Carhartt WIP.
  jeans: { ...LEGS, hip: [of('hip', 0.5, [1.5, 5.5], 1.5)], thigh: [of('hip', 0.3, [-1, 5.5], 1.5), of('thigh', 0.5, [0.5, 5.5], 1.5)] },
  // 55 at the hip over 8 brands and 34 at the thigh over 6. How long shorts should be is a matter of taste, so only the ones a person owns say it.
  shorts: { trouserWaistband: LEGS.trouserWaistband, hip: [of('hip', 0.5, [2, 6.5], 1.6)], thigh: [of('hip', 0.31, [-1, 6], 1.8), of('thigh', 0.5, [1, 7], 1.8)], frontRise: LEGS.frontRise },
};

/**
 * Trousers and shorts that come in letters have a drawstring or elastic more often than not, and their waistband lies narrower than the body it is for.
 * Over 28 garment charts (`src/sizing/charts`) the middle is 2 cm flat below half the waist of the letter, half of them between 3 below and half a centimeter above.
 */
export const DRAWN_WAISTBAND: Room = of('trouserWaist', 0.5, [-5, 1], 1.2);
/**
 * The same with a waist in inches on the label. Measured trousers with a cord are a centimeter narrower than others (`src/sizing/model.generated.ts`). That the cord makes up for about one size is assumed.
 */
export const CORDED_WAISTBAND: Room = of('trouserWaist', 0.5, [-1.5, 2], 1);
/**
 * Centimeters flat that a kind of jacket has more or less than outerwear in the same size, at the lower and at the upper end. `src/sizing/model.generated.ts` has learned it from measured pieces.
 * Designers cut their coats wide, and that only moves the upper end: eight plain ones of two stores have 57 to 60 in M, hardly more than a jacket.
 */
export const KIND_ROOM: Record<JacketKind, Partial<Record<RoomField, [number, number]>>> = {
  blazer: { chest: [-3, -3], shoulder: [-1.5, -1.5], waist: [-4.5, -4.5], hem: [-2, -2], backLength: [5, 5], frontLength: [4, 4] },
  coat: { chest: [1, 2.5], shoulder: [0, 1.5], waist: [0, 1], hem: [2, 4] },
};
const LETTERED = /^\s*(?:\d{1,2}x[ -]?|x+[ -]?)?(?:s|m|l|small|medium|large)\b/i;
/** Some designers count 1, 2, 3 instead, and cut the same soft waistband. */
const COUNTED = /^\s*(?:JP\s*)?\d\s*$/i;
export const isLettered = (label: string): boolean => LETTERED.test(label) || COUNTED.test(label);

/**
 * Centimeters flat that a cut takes away or adds, against a regular one in the same size.
 * Slim and relaxed are from the same lists (slim shirts 56 against 58, slim tees 51.5 against 53.5, slim trousers 54 against 55.5 at the hip and 28 against 32 at the thigh).
 * Skinny is assumed to be one more step. Too few pieces in the lists say relaxed or oversized, so those two are assumed, with the same numbers that `src/sizing/model.assumed.ts` starts from.
 * What a wide cut adds is for the look. It only moves the upper end of a range, because nobody has to fill a wide piece.
 */
export const FIT_ROOM: Record<FitWord, Partial<Record<RoomField, number>>> = {
  skinny: { chest: -3.5, shoulder: -1.5, waist: -3.5, hem: -3, hip: -3, thigh: -4, frontRise: -2 },
  slim: { chest: -2, shoulder: -1, waist: -2, hem: -2, hip: -1.5, thigh: -3, frontRise: -1.5 },
  regular: {},
  relaxed: { chest: 3, shoulder: 2, waist: 3, hem: 3, hip: 2, thigh: 2.5 },
  oversized: { chest: 6, shoulder: 6, waist: 6, hem: 6, hip: 4, thigh: 4 },
};

// The body ---------------------------------------------------------------------------
/** One part of the body, with its error all the way around. `usual_size` when there was no more to go on than the letter someone usually takes. */
export interface Part { cm: number; sd: number; from: 'body' | 'usual_size' }
export type Parts = Partial<Record<BodyPart, Part>>;

/** The chest that each letter is cut for, the middle of the same body charts. */
const LETTER_CHEST: Record<string, number> = { XXS: 85, XS: 89, S: 94, M: 99.5, L: 106, XL: 112, XXL: 118, XXXL: 123 };
const LETTER: Record<string, string> = { SMALL: 'S', MEDIUM: 'M', LARGE: 'L', '2XS': 'XXS', '2XL': 'XXL', '3XL': 'XXXL' };
/** The body that goes with the size someone usually takes. Nothing for a number, because that could be a collar, a chest or a waist. */
export const chestOfLetter = (size: string | undefined): number | null => {
  const letter = (size ?? '').trim().toUpperCase();
  return LETTER_CHEST[LETTER[letter] ?? letter] ?? null;
};

/** The error of a tape around a body. */
const TAPE = 1;
/**
 * Fills in what nobody measured from what is there. The lines come from the same body charts (chest 94, 99.5, 106, 112 with waist 78, 84, 90, 96 and hip 98, 103, 108, 113), and the errors say how much people differ from a chart.
 */
export function partsOf(body: BodyReference | null | undefined, usualSize?: string): Parts {
  const b = body ?? { fullChestCm: null };
  const parts: Parts = {};
  const from = (cm: number | null | undefined, plus: number, sd: number): Part | undefined => (cm ? { cm: cm + plus, sd, from: 'body' } : undefined);
  const line = (p: Part | undefined, slope: number, plus: number, sd: number): Part | undefined => (p ? { cm: slope * p.cm + plus, sd: Math.hypot(slope * p.sd, sd), from: p.from } : undefined);
  const set = (part: BodyPart, ...ways: (Part | undefined)[]) => {
    const found = ways.find((w) => w);
    if (found) parts[part] = found;
  };
  const waist = from(b.naturalWaistCm, 0, TAPE) ?? from(b.navelCm, -2, 2) ?? from(b.trouserWaistCm, -2, 2);
  const letter = chestOfLetter(usualSize);
  const chest = from(b.fullChestCm, 0, TAPE) ?? from(b.upperChestCm, -2, 2) ?? line(waist, 1, 15.5, 5) ?? (letter ? { cm: letter, sd: 4, from: 'usual_size' } : undefined);
  set('chest', chest);
  set('waist', waist, line(chest, 1, -15.5, 5));
  set('trouserWaist', from(b.trouserWaistCm, 0, TAPE), from(b.navelCm, 1, 2), from(b.naturalWaistCm, 2, 2), line(chest, 1, -13.5, 5.5));
  set('hip', from(b.seatCm, 0, TAPE), from(b.highHipCm, 5, 2.5), line(parts.trouserWaist, 0.83, 31.5, 4));
  set('neck', from(b.neckCm, 0, 0.5), line(chest, 0.2, 19, 1.2));
  set('shoulder', from(b.shoulderWidthAnatomicalCm, 0, TAPE));
  set('sleeve', from(b.sleeveCm, 0, TAPE));
  set('inseam', from(b.inseamCm, 0, TAPE));
  set('thigh', from(b.thighCm, 0, TAPE));
  set('height', from(b.heightCm, 0, TAPE));
  return parts;
}
