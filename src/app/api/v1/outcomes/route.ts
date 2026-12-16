import { route } from '@/app/api/handler';
import { listOutcomes, logOutcome, outcomeView, reportOn } from '@/server/services/outcomes';

export const GET = route('GET /outcomes', async ({ db }) => {
  const all = await listOutcomes(db);
  return { items: all.map(outcomeView), report: reportOn(all) };
});
export const POST = route('POST /outcomes', async ({ db, input }) => outcomeView(await logOutcome(db, input)));
