import { route } from '@/app/api/handler';
import { finishJobs } from '@/server/services/jobs';
import { listSaved, saveItem } from '@/server/services/saved';

export const GET = route('GET /saved', async ({ db }) => {
  await finishJobs(db);
  return { items: await listSaved(db) };
});
export const POST = route('POST /saved', ({ db, input }) => saveItem(db, input));
