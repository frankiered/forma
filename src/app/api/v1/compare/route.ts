import { route } from '@/app/api/handler';
import { compare } from '@/server/services/compare';
import { finishJobs } from '@/server/services/jobs';

export const GET = route('GET /compare', async ({ db, input }) => {
  await finishJobs(db);
  return compare(db, input);
});
