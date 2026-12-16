import { route } from '@/app/api/handler';
import { garmentView, oneGarment } from '@/server/services/garment-views';
import { getGarment, removeGarment, updateGarment } from '@/server/services/garments';
import { photoIds } from '@/server/services/photos';

export const GET = route('GET /garments/:id', ({ db, id }) => getGarment(db, id), oneGarment);
export const PATCH = route('PATCH /garments/:id', ({ db, id, input }) => updateGarment(db, id, input, garmentView), oneGarment);
export const DELETE = route('DELETE /garments/:id', async ({ db, id, photos, later }) => {
  const pictures = await photoIds(db, id);
  await removeGarment(db, id);
  if (pictures.length) later(() => photos.remove(pictures));
  return { ok: true as const };
});
