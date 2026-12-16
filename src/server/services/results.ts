import { z } from 'zod';
import { availabilitySchema, categorySchema, cutSchema, hemSchema, landmarkSchema, methodSchema, reliabilitySchema, unitSchema } from '@/domain/schemas';
import type { ParsedProduct } from '../import/types';

/**
 * What a reader hands over is checked again before it is stored, because it was made from a page that anyone could have written.
 * Long words are cut. An address that is not a web address is dropped, so it can never become a link.
 */
const text = (max: number) => z.string().transform((s) => s.slice(0, max));
const web = (value: unknown): string | null => {
  const r = z.url({ protocol: /^https?$/ }).max(2000).safeParse(value);
  return r.success ? r.data : null;
};
const link = z.unknown().transform((v) => web(v) ?? '');
const length = z.number().positive().max(1000);

export const parsedProduct = z.object({
  retailer: text(60), url: z.url({ protocol: /^https?$/ }).max(2000), title: text(200), brand: text(80), reference: text(120), category: categorySchema, country: text(2), currency: text(3),
  composition: text(400), cut: cutSchema, hemType: hemSchema, fitText: text(1000), imageUrl: z.unknown().transform(web),
  variants: z.array(z.object({
    colour: text(80), size: text(20), price: z.number().nonnegative().nullable(), currency: text(3), availability: availabilitySchema, note: text(300), url: link, gtin: text(40).optional(), colourCode: text(40).optional(), length: text(20).optional(),
  })).max(2000),
  measurements: z.array(z.object({ size: text(20), field: text(40), cm: length, originalValue: length, originalUnit: unitSchema, method: methodSchema, landmark: landmarkSchema, reliability: reliabilitySchema, excerpt: text(300) })).max(2000),
  bodyRanges: z.array(z.object({ size: text(20), measure: z.enum(['chest', 'waist', 'hip', 'neck', 'height', 'other']), minCm: length, maxCm: length, original: text(80) })).max(1000),
  evidence: z.array(z.object({ field: text(60), value: text(400), excerpt: text(600), reliability: reliabilitySchema })).max(200),
  notes: z.array(text(400)).max(60), rejected: z.array(z.object({ what: text(200), why: text(300) })).max(200), fetchedAt: z.iso.datetime(),
  images: z.array(z.unknown()).transform((list) => list.flatMap((v) => web(v) ?? []).slice(0, 30)).optional(),
  condition: z.enum(['new', 'used', 'unknown']).optional(), seller: text(120).optional(), sold: z.boolean().optional(), styleCode: text(80).optional(), season: text(40).optional(),
}) satisfies z.ZodType<ParsedProduct>;

export const pageResult = z.object({ product: parsedProduct, chosen: z.object({ colour: text(80), size: text(20) }).nullable() });
export const searchResult = z.object({
  products: z.array(parsedProduct).max(60), messages: z.array(text(400)).max(40),
  unverified: z.array(z.object({ url: z.unknown().transform(web), title: text(200), reason: text(300) })).max(100).transform((list) => list.flatMap((u) => (u.url ? [{ ...u, url: u.url }] : []))),
});
