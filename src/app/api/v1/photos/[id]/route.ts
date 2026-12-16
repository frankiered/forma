import { route } from '@/app/api/handler';
import { removePhoto } from '@/server/services/photos';

export const DELETE = route('DELETE /photos/:id', async ({ db, id, photos, later }) => {
  await removePhoto(db, id);
  later(() => photos.remove([id]));
  return { ok: true as const };
});
