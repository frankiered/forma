import { route } from '@/app/api/handler';
import { removeOutcome } from '@/server/services/outcomes';

export const DELETE = route('DELETE /outcomes/:id', async ({ db, id }) => {
  await removeOutcome(db, id);
  return { ok: true as const };
});
