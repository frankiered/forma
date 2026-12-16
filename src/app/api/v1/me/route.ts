import { route } from '@/app/api/handler';
import { meOf } from '@/server/services/account';
import { finishJobs, tidy } from '@/server/services/jobs';

/** The first call of every visit, so it is also the moment to take in finished work and to clear away what is no longer needed. */
export const GET = route('GET /me', async ({ db, caller }) => {
  await finishJobs(db);
  await tidy(db);
  return meOf(db, caller.claims);
});
