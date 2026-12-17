import { CHARTS } from './charts.generated';
import { chartBook } from './model.charts';
import { makeModel, type ModelPiece } from './model.core';
import { LEARNED } from './model.generated';
import { makeSizes } from './model.made';
import type { Expected } from './types';

const BOOK = chartBook(CHARTS);

/**
 * What every size of a piece measures, flat and in cm, each number with its error and where it comes from. Pieces with everything in common share one answer, so read it and do not write into it.
 *
 * Best first: measured on this piece, worked out from its other numbers, the brand's garment charts and other pieces, the brand's size chart with the usual room, what the label means everywhere.
 * Sources are not picked but added up by their errors. How is in `model.core.ts`, what it stands on is in `model.generated.ts`, and what nobody has measured is in `model.assumed.ts`.
 */
export const expectedFor: (piece: ModelPiece) => Map<string, Expected> = makeModel(LEARNED, CHARTS, BOOK);
/** The sizes in which this brand makes such a piece, by its own charts, in the spelling of the chart, smallest first. Empty where no chart of the brand says so. For stores whose lists name no sizes. */
export const sizesMade: (piece: Pick<ModelPiece, 'brand' | 'store' | 'category' | 'title' | 'signs'>) => string[] = makeSizes(BOOK);
export type { Measured, ModelPiece } from './model.core';
