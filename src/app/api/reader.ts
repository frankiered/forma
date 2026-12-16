import type { EndpointName } from '@/contract/v1';
import { finishJobs, jobsToAsk } from '@/server/services/jobs';
import type { Call } from './handler';

/** Work that has to do with pages being read: first takes in what has finished, and afterwards tells the page reader what is waiting. */
export async function withReader<N extends EndpointName, T>({ db, deps, later }: Pick<Call<N>, 'db' | 'deps' | 'later'>, work: () => Promise<T>): Promise<T> {
  await finishJobs(db);
  const value = await work();
  const waiting = await jobsToAsk(db);
  if (waiting.length) later(() => deps.askReader(waiting));
  return value;
}
