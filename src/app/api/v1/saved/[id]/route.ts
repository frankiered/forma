import { route } from '@/app/api/handler';
import { removeSaved, updateSaved } from '@/server/services/saved';

export const PATCH = route('PATCH /saved/:id', ({ db, id, input }) => updateSaved(db, id, input));
export const DELETE = route('DELETE /saved/:id', async ({ db, id }) => {
  await removeSaved(db, id);
  return { ok: true as const };
});
