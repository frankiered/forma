import type { Garment as GarmentView } from '@/contract/v1';
import { categoryOf } from '@/domain/categories';
import type { Garment } from './garments';
import { withAddresses, type PhotoFolder } from './photos';

/** A garment as the clients see it. Without `pictures`, its photos are listed but cannot be opened yet. */
export function garmentView(g: Garment, pictures?: Awaited<ReturnType<typeof withAddresses>>): GarmentView {
  const { sourceOutcomeId: _source, photos, measurements, ...rest } = g;
  return {
    ...rest,
    measurements: categoryOf(g.category).fields.flatMap((f) => (measurements[f.key] ? [{ field: f.key, label: f.label, ...measurements[f.key]! }] : [])),
    photos: photos.map((p) => pictures?.get(p.id) ?? { id: p.id, caption: p.caption, url: '', expiresAt: g.updatedAt }),
  };
}
export async function garmentViews(folder: PhotoFolder, garments: Garment[]): Promise<GarmentView[]> {
  const pictures = await withAddresses(folder, garments.flatMap((g) => g.photos));
  return garments.map((g) => garmentView(g, pictures));
}
export const oneGarment = async (g: Garment, { photos }: { photos: PhotoFolder }): Promise<GarmentView> => (await garmentViews(photos, [g]))[0]!;
