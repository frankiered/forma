import { route } from '@/app/api/handler';
import { removeBody, updateBody } from '@/server/services/body';

export const PATCH = route('PATCH /body/:id', ({ db, id, input }) => updateBody(db, id, input));
export const DELETE = route('DELETE /body/:id', async ({ db, id }) => {
  await removeBody(db, id);
  return { ok: true as const };
});
