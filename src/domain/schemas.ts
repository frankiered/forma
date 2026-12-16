import { z } from 'zod';
import { REGIONS, SCORED_FIELDS, type ScoredField } from '@/engine/types';
import { CATEGORY_IDS } from './categories';

const text = (max = 200) => z.string().trim().max(max);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date such as 2026-01-31');
const positive = z.number().finite().positive().max(1000);

export const unitSchema = z.enum(['cm', 'in']);
export const stretchSchema = z.enum(['none', 'low', 'medium', 'high', 'unknown']);
export const hemSchema = z.enum(['straight', 'curved', 'split', 'unknown']);
export const cutSchema = z.enum(['standard', 'unusual']);
export const methodSchema = z.enum(['flat_rested', 'flat_retailer', 'circumference_halved', 'unstated', 'stretched']);
export const landmarkSchema = z.enum(['same', 'similar', 'unknown', 'different']);
export const reliabilitySchema = z.enum(['owner_measured', 'retailer_product', 'manual', 'retailer_generic']);
export const availabilitySchema = z.enum(['in_stock', 'out_of_stock', 'unknown']);
export const categorySchema = z.enum(CATEGORY_IDS);

export const ratingsSchema = z.partialRecord(z.enum(REGIONS), z.number().int().min(-3).max(3));
const overall = z.number().min(0).max(10).nullable();
const rideUp = z.number().int().min(0).max(3).nullable();

// Body ------------------------------------------------------------------------
export const bodyDataSchema = z.strictObject({
  context: z.record(text(40), z.union([z.number().finite(), text(80), z.null()])),
  values: z.record(text(40), positive.nullable()),
  pairs: z.record(text(40), z.strictObject({ left: positive.nullable(), right: positive.nullable() })),
  unknown: z.array(text(80)).max(40),
});
export type BodyData = z.infer<typeof bodyDataSchema>;
export const bodyInputSchema = z.object({ label: text(80).min(1), measuredOn: isoDate.nullable(), notes: text(2000), data: bodyDataSchema });
export type BodyInput = z.infer<typeof bodyInputSchema>;

// Wardrobe --------------------------------------------------------------------
export const garmentMeasurementSchema = z.object({
  originalValue: positive, originalUnit: unitSchema, method: methodSchema.default('flat_rested'), landmark: landmarkSchema.default('same'),
  reliability: reliabilitySchema.default('owner_measured'), washState: text(80).default(''), source: text(300).default(''),
});
export const garmentInputSchema = z.object({
  name: text(120).min(1), brand: text(80).default(''), reference: text(120).default(''), labelSize: text(30).default(''),
  category: categorySchema, colour: text(80).default(''), composition: text(200).default(''), stretch: stretchSchema.default('unknown'),
  cut: cutSchema.default('standard'), hemType: hemSchema.default('unknown'), washState: text(80).default(''), isReference: z.boolean().default(true),
  overall: overall.default(null), feedback: ratingsSchema.default({}), notes: text(4000).default(''),
  measurements: z.record(text(40), garmentMeasurementSchema).default({}),
});
export type GarmentInputData = z.input<typeof garmentInputSchema>;
export const wearSchema = z.object({ wornOn: isoDate, ratings: ratingsSchema, overall, movement: text(1000), rideUp, notes: text(2000) });
export const washSchema = z.object({ washedOn: isoDate, method: text(200), notes: text(1000) });

// Products --------------------------------------------------------------------
const sizeName = text(20).min(1);
export const measurementRowSchema = z.object({
  size: sizeName, field: text(40).min(1), value: positive.nullable(), unit: unitSchema,
  /** True when the number runs all the way around, so it must be halved. */
  loop: z.boolean().default(false),
  method: methodSchema.default('unstated'), landmark: landmarkSchema.default('unknown'),
  reliability: z.enum(['manual', 'owner_measured']).default('manual'), origin: z.enum(['manual', 'paste']).default('manual'), excerpt: text(300).default(''),
});
export type MeasurementRowInput = z.input<typeof measurementRowSchema>;
export const measurementRowsSchema = z.array(measurementRowSchema).max(600);
export const bodyRangeSchema = z.object({
  size: sizeName, measure: z.enum(['chest', 'waist', 'hip', 'neck', 'height', 'other']), minCm: positive, maxCm: positive, original: text(80),
}).refine((r) => r.maxCm >= r.minCm, 'The range runs backwards');
export const httpUrl = z.url({ protocol: /^https?$/, message: 'Use a full web address' }).max(2000);
export const productInputSchema = z.object({
  title: text(200).min(1), brand: text(80).default(''), url: httpUrl.nullable().default(null), reference: text(120).default(''),
  category: categorySchema.default('tshirt'), country: text(2).default('US'), currency: text(3).default('USD'), composition: text(200).default(''),
  stretch: stretchSchema.default('unknown'), cut: cutSchema.default('standard'), hemType: hemSchema.default('unknown'), notes: text(2000).default(''),
  price: z.number().nonnegative().max(100000).nullable().default(null), colour: text(80).default(''),
});
export type ProductInputData = z.input<typeof productInputSchema>;
export const productPatchSchema = z.object({
  title: text(200).min(1), brand: text(80), composition: text(200), stretch: stretchSchema, cut: cutSchema, hemType: hemSchema, notes: text(2000), category: categorySchema,
  chooseMeasurementId: text(60),
}).partial();

// Outcomes --------------------------------------------------------------------
export const outcomeSchema = z.object({
  productId: text(60).min(1), size: sizeName, colour: text(80).default(''), decision: z.enum(['ordered', 'kept', 'returned', 'tried_in_store']),
  happenedOn: isoDate, ratings: ratingsSchema, overall, movement: text(1000), rideUp, notes: text(2000),
});
export type OutcomeInput = z.input<typeof outcomeSchema>;

// Settings --------------------------------------------------------------------
const perField = <T extends z.ZodType>(value: T) => z.strictObject(Object.fromEntries(SCORED_FIELDS.map((f) => [f, value])) as Record<ScoredField, T>);
const bandSchema = z.strictObject({ min: positive, max: positive }).refine((b) => b.max >= b.min, 'The upper end must not be below the lower end');
export const settingsSchema = z.strictObject({
  calibratedCategories: z.array(text(30)).min(1),
  weights: perField(z.number().min(0).max(100)).refine((w) => Object.values(w).some((v) => v > 0), 'At least one weight must be above zero'),
  scales: perField(z.number().positive().max(20)),
  bands: z.strictObject({ low: perField(bandSchema).nullable(), medium: perField(bandSchema).nullable() }),
  minCoverage: z.number().min(0).max(100), goodCoverage: z.number().min(0).max(100),
  strongScore: z.number().min(0).max(100), tryFirstScore: z.number().min(0).max(100),
  chestSeriousBelowCm: z.number().positive().max(20), shoulderSeriousBelowCm: z.number().positive().max(20), similarDistance: z.number().positive().max(20),
  silhouetteWarning: z.strictObject({ waistAtLeast: positive, hemAtLeast: positive }).nullable(),
  feedback: z.strictObject({ minItems: z.number().int().min(2).max(20), stepCm: z.number().positive().max(5) }),
}).refine((s) => s.strongScore > s.tryFirstScore, 'The strong match score must be above the try first score');

export const preferencesSchema = z.object({
  unit: unitSchema.default('cm'), country: text(2).default('US'), currency: text(3).default('USD'), priceCap: z.number().positive().max(100000).nullable().default(null),
  hem: hemSchema.default('straight'), brands: z.array(text(60)).max(30).default([]), usualSize: text(20).default(''), minimalBranding: z.boolean().default(true),
  styleGoal: text(600).default(''), offline: z.boolean().default(false),
});
export type Preferences = z.infer<typeof preferencesSchema>;

// Seed ------------------------------------------------------------------------
const pairBand = z.tuple([positive, positive]);
const seedBands = perField(pairBand);
export const seedSchema = z.strictObject({
  format: z.literal('frankiefit-seed'), version: z.literal(1), seedId: text(80).min(1),
  profile: z.object({ market: text(2), currency: text(3), styleGoal: text(600), usualSizes: z.record(text(20), text(20)) }),
  body: bodyDataSchema.extend({ seedKey: text(40).min(1), label: text(80), measuredOn: isoDate.nullable(), notes: text(2000) }),
  garments: z.array(z.strictObject({
    seedKey: text(40).min(1), name: text(120).min(1), brand: text(80), reference: text(120), labelSize: text(30), category: categorySchema, colour: text(80),
    composition: text(200), stretch: stretchSchema, washState: text(80), hemType: hemSchema, overall, measurements: z.record(text(40), positive), feedback: ratingsSchema, notes: text(4000),
  })).max(200),
  calibration: z.strictObject({
    category: categorySchema, bands: z.strictObject({ low: seedBands, medium: seedBands }),
    silhouetteWarning: z.strictObject({ waistAtLeast: positive, hemAtLeast: positive }),
  }),
});

/** One readable line from a validation failure. */
export function explain(error: z.ZodError): string {
  return error.issues.slice(0, 4).map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`).join('. ');
}
