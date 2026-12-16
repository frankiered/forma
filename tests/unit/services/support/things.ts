import { randomUUID } from 'node:crypto';
import type { Db } from '@/server/db/db';
import type { ParsedProduct } from '@/server/import/types';
import type { PhotoFolder } from '@/server/services/photos';
import { createProduct, setMeasurements } from '@/server/services/products';

export const IDEAL = { shoulder: 43, chest: 51, waist: 46, hem: 46.5, frontLength: 65, sleeveLength: 20.5, sleeveOpening: 18, collar: 21 };

export const row = (size: string, field: string, value: number, more = {}) => ({ size, field, value, unit: 'cm' as const, loop: false, method: 'flat_rested' as const, landmark: 'same' as const, ...more });
export const rows = (size: string, values: Record<string, number>) => Object.entries(values).map(([f, v]) => row(size, f, v));

/** A tee typed in by hand, with numbers for size M. */
export async function tee(db: Db, title = 'Synthetic tee', values: Record<string, number> | null = IDEAL, more = {}): Promise<string> {
  const p = await createProduct(db, { title, brand: 'Nowhere', category: 'tshirt', stretch: 'low', hemType: 'straight', ...more });
  if (values) await setMeasurements(db, p.id, rows('M', values));
  return p.id;
}
export const entry = (productId: string, over = {}) => ({ productId, size: 'M', decision: 'kept' as const, happenedOn: '2026-03-01', ratings: {}, overall: null, movement: '', rideUp: null, notes: '', ...over });

export const page = (over: Partial<ParsedProduct> = {}): ParsedProduct => ({
  retailer: 'generic', url: 'https://shop.example/tee', title: 'Page tee', brand: 'Shop', reference: '', category: 'tshirt', country: 'US', currency: 'USD', composition: '100% cotton', cut: 'standard', hemType: 'straight', fitText: '', imageUrl: null,
  variants: ['White', 'Navy'].map((colour) => ({ colour, size: 'M', price: 40, currency: 'USD', availability: 'in_stock' as const, note: '', url: 'https://shop.example/tee' })),
  measurements: [measured('chest', 50), measured('shoulder', 43)],
  bodyRanges: [], evidence: [{ field: 'composition', value: '100% cotton', excerpt: '100% cotton', reliability: 'retailer_product' }], notes: [], rejected: [], fetchedAt: '2026-01-02T00:00:00.000Z', ...over,
});
export const measured = (field: string, cm: number, size = 'M'): ParsedProduct['measurements'][number] =>
  ({ size, field, cm, originalValue: cm, originalUnit: 'cm', method: 'flat_retailer', landmark: 'similar', reliability: 'retailer_product', excerpt: `${field}: ${cm}` });

/** Pictures in memory. `files` is shared, so a test can look into every folder at once. */
export function memoryPhotos(files = new Map<string, Uint8Array>()): { files: Map<string, Uint8Array>; folder(owner: string): PhotoFolder } {
  return {
    files,
    folder: (owner) => ({
      put: async (id, jpeg) => void files.set(`${owner}/${id}.jpg`, jpeg),
      read: async (id) => files.get(`${owner}/${id}.jpg`) ?? null,
      sign: async (ids, seconds) => new Map(ids.filter((id) => files.has(`${owner}/${id}.jpg`)).map((id) => [id, `https://pictures.example/${owner}/${id}.jpg?for=${seconds}&token=${randomUUID()}`])),
      remove: async (ids) => ids.forEach((id) => files.delete(`${owner}/${id}.jpg`)),
    }),
  };
}
