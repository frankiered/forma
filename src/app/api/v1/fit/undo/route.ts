import { route } from '@/app/api/handler';
import { fitView, undoSettings } from '@/server/services/settings';

export const POST = route('POST /fit/undo', async ({ db }) => {
  await undoSettings(db);
  return fitView(db);
});
