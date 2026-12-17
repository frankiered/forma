import { z } from 'zod';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from '@/domain/categories';
import { BODY_PARTS, type SizingChart } from './types';

const name = z.string().trim().min(1).max(60);
const number = z.number().positive().max(400);
/** Believable numbers in centimeters, widths all the way around. Outside this a chart was misread. */
const BODY: Record<string, [number, number]> = { chest: [70, 170], waist: [55, 170], trouserWaist: [55, 170], hip: [70, 175], neck: [30, 56], shoulder: [35, 62], sleeve: [70, 105], inseam: [60, 100], thigh: [40, 95], height: [145, 215] };
const fieldsOf = (garments: CategoryId[]) => new Set(garments.flatMap((g) => [...CATEGORIES[g].fields.map((f) => f.key as string)]));

export const sizingChart = z.object({
  brand: z.array(name).min(1), stores: z.array(z.string().regex(/^[a-z0-9]{2,40}$/)).min(1).optional(), garments: z.array(z.enum(CATEGORY_IDS)).min(1), fit: z.array(name).min(1).optional(),
  of: z.enum(['body', 'garment']), unit: z.enum(['cm', 'in']), widths: z.enum(['flat', 'around']).optional(),
  source: z.object({ url: z.string().url().startsWith('https://'), readAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), says: z.string().max(200) }).strict(),
  basis: z.enum(['published', 'sampled']), pieces: z.number().int().positive().optional(),
  sizes: z.array(z.object({ size: name, also: z.array(name).optional(), is: z.record(z.string(), z.union([number, z.tuple([number, number])])) }).strict()).min(1),
}).strict().superRefine((c, ctx) => {
  const wrong = (message: string) => ctx.addIssue({ code: 'custom', message });
  if (c.of === 'garment' && !c.widths) wrong('A garment chart has to say whether widths are flat or around.');
  if (c.basis === 'sampled' && !c.pieces) wrong('A sampled chart has to say how many pieces it stands on.');
  const allowed = c.of === 'body' ? new Set<string>(BODY_PARTS) : fieldsOf(c.garments);
  const seen = new Set<string>();
  const largest = new Map<string, number>();
  for (const s of c.sizes) {
    if (seen.has(s.size.toLowerCase())) wrong(`Size ${s.size} is there twice.`);
    seen.add(s.size.toLowerCase());
    if (!Object.keys(s.is).length) wrong(`Size ${s.size} has no numbers.`);
    for (const [key, value] of Object.entries(s.is)) {
      if (!allowed.has(key)) { wrong(`${key} is not known for this chart.`); continue; }
      const [min, max] = Array.isArray(value) ? value : [value, value];
      if (min > max) wrong(`${s.size} ${key}: the range is upside down.`);
      const cm = (n: number) => (c.unit === 'in' ? n * 2.54 : n);
      const limits = BODY[key];
      if (c.of === 'body' && limits && (cm(min) < limits[0] || cm(max) > limits[1])) wrong(`${s.size} ${key}: ${min} to ${max} ${c.unit} is not a man's size.`);
      const before = largest.get(key);
      if (before !== undefined && max < before) wrong(`${s.size} ${key}: smaller than the size before. List sizes from small to large.`);
      largest.set(key, max);
    }
  }
});
export const parseChartFile = (raw: unknown): SizingChart[] => z.array(sizingChart).min(1).parse(raw) as SizingChart[];
