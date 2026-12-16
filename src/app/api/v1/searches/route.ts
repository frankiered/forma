import { route } from '@/app/api/handler';
import { forgetSearches, listSearches } from '@/server/services/search';

export const GET = route('GET /searches', async ({ db }) => ({ items: await listSearches(db) }));
export const DELETE = route('DELETE /searches', async ({ db }) => {
  await forgetSearches(db);
  return { ok: true as const };
});
