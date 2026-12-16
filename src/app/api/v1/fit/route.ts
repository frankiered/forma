import { route } from '@/app/api/handler';
import { fitView, saveSettings, suggestionViews } from '@/server/services/settings';

export const GET = route('GET /fit', async ({ db }) => ({ current: await fitView(db), suggestions: await suggestionViews(db) }));
export const PUT = route('PUT /fit', async ({ db, input }) => {
  await saveSettings(db, input.settings, input.reason || 'Changed by you', input.version);
  return fitView(db);
});
