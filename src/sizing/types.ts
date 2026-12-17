import type { CategoryId } from '@/domain/categories';

/**
 * What is known about how brands cut, so that a piece without its own measurements still gets an answer.
 * Everything here is about clothes. Nothing here is about a person, and nothing here is guessed: a chart says where it was read.
 */

/** Parts of a body, as size charts name them. `waist` is the natural waist, `trouserWaist` where trousers sit. `sleeve` is from the center back over the shoulder to the wrist. */
export const BODY_PARTS = ['chest', 'waist', 'trouserWaist', 'hip', 'neck', 'shoulder', 'sleeve', 'inseam', 'thigh', 'height'] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

/** One published size chart, with its numbers as printed. Turning inches into centimeters and loops into widths is left to the code. */
export interface SizingChart {
  /** The names that listings use for this brand. Upper and lower case, spaces and punctuation do not matter. */
  brand: string[];
  /** Only for pieces of these stores, where a store has a chart of its own for a brand. Left out, it counts everywhere. */
  stores?: string[];
  garments: CategoryId[];
  /** Only for pieces whose name or text has one of these words, such as `slim`. Left out, it counts for every cut. */
  fit?: string[];
  /** `body`: the person it is cut for. `garment`: the piece itself. */
  of: 'body' | 'garment';
  unit: 'cm' | 'in';
  /** For a garment: whether its widths were taken across (`flat`) or all the way around (`around`). */
  widths?: 'flat' | 'around';
  source: { url: string; readAt: string; /** The chart's own words on how it measures or who it is for, at most 200 characters. */ says: string };
  /** `published` is one printed chart. `sampled` is the middle of several pieces' own charts, and `pieces` is how many. */
  basis: 'published' | 'sampled';
  pieces?: number;
  /** A single number or a range. Keys are body parts for a body chart and measurement fields (`src/domain/categories.ts`) for a garment chart. */
  sizes: { size: string; /** Other names of the same size in this brand's own conversion table, such as `40` or `IT 50`. */ also?: string[]; is: Record<string, number | [number, number]> }[];
}

/** One measurement of one size as well as it can be known. Widths are flat, in centimeters. */
export interface Guess {
  cm: number;
  /** Two thirds of such guesses are nearer than this. For a number from a tape it is the tape's own error. */
  sd: number;
  /** Best first: measured on this piece, worked out from its other numbers, the brand's garment chart, the brand's body chart with the usual room, what the label means everywhere. */
  from: 'piece' | 'derived' | 'garment_chart' | 'body_chart' | 'label';
  /** For the person, in a few words: `Sunspel's size chart, with the usual room of a regular T-shirt`. */
  why: string;
}
/** By field of `src/domain/categories.ts`: `chest`, `trouserWaistband` and so on. */
export type Expected = Partial<Record<string, Guess>>;

/** How a piece is cut, as its own words say it. */
export type FitWord = 'skinny' | 'slim' | 'regular' | 'relaxed' | 'oversized';
export interface FitSigns {
  fit: FitWord | null;
  cropped: boolean;
  /** What the store advises: -1 to take a size smaller, 1 larger, 0 true to size, null when it says nothing. */
  advice: -1 | 0 | 1 | null;
  /** `sure` when the store states it, otherwise worked out from the fabric. */
  stretch: { level: 'none' | 'low' | 'medium' | 'high'; sure: boolean } | null;
  /** The words that were found, for showing. */
  heard: string[];
}
