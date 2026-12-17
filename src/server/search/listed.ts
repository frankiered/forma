import { z } from 'zod';
import { CATEGORY_IDS, type CategoryId } from '@/domain/categories';
import { storeFor } from '@/retailers';
import type { ListedPiece } from '@/retailers/contract';

/** So many pieces of one store's garment fit in the time that a function on the server has. */
const MOST_LISTED = 300;
/** A computer at home has the time for more. The database takes no more than this at once. */
export const MOST_AT_HOME = 1000;
const word = (max: number) => z.string().transform((s) => s.slice(0, max));
const picture = z.url({ protocol: /^https$/ }).max(2000);
const listed = z.object({
  url: z.url({ protocol: /^https$/ }).max(2000), title: word(200).refine((t) => !!t.trim()), brand: word(80), category: z.enum(CATEGORY_IDS), imageUrl: picture.nullable().catch(null), currency: z.string().regex(/^([A-Z]{3})?$/).catch(''),
  condition: z.enum(['new', 'used']).optional().catch(undefined), pictures: z.array(z.object({ colour: word(80), imageUrl: picture })).max(30).optional().catch(undefined), composition: word(400).optional(), text: word(600).optional(),
  chart: z.object({ rows: z.array(z.array(word(60)).max(20)).min(2).max(40), about: word(300) }).optional().catch(undefined),
  variants: z.array(z.object({ colour: word(80), size: word(20), length: word(20).optional(), price: z.number().positive().max(1_000_000).nullable(), availability: z.enum(['in_stock', 'out_of_stock', 'unknown']) })).max(200),
});
/** Pages are written by strangers. A piece that makes no sense, or that points away from its store, is dropped and the others stay. */
export const checked = (store: string, garment: CategoryId, pieces: ListedPiece[], most = MOST_LISTED): ListedPiece[] =>
  pieces.slice(0, most).flatMap((p) => {
    const r = listed.safeParse(p);
    return r.success && r.data.category === garment && storeFor(new URL(r.data.url))?.id === store ? [r.data] : [];
  });
