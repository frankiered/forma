import type { SearchPlan } from '@/server/search/plan';
import type { ShoppingQuery } from '@/server/search/query';
import type { PageResult, SearchJobResult } from '@/server/services/ports';

/** The codes of the contract that a reader may end a job with. `network` and `failed` are tried once more by the queue. */
export type JobCode = 'needs_page' | 'blocked' | 'robots' | 'not_a_product' | 'not_found' | 'rate_limited' | 'network' | 'failed';
interface Taken { id: string; lease: string; url: string | null; attempt: number }
export type Job =
  | (Taken & { kind: 'import' | 'refresh'; payload: { fresh?: boolean; light?: boolean; sharedUrl?: string | null } })
  | (Taken & { kind: 'search'; payload: { query: ShoppingQuery; plan?: SearchPlan; stores?: string[] } });

/** The functions in supabase/migrations/20261216000300_jobs.sql, and nothing else of the database. */
export interface Queue {
  claim(id: string): Promise<Job | null>;
  /** False when the work should stop. */
  beat(job: Job, message?: string): Promise<boolean>;
  /** Keeps what a search has found so far. False when the work should stop. */
  progress(job: Job, result: SearchJobResult, message: string): Promise<boolean>;
  complete(job: Job, result: PageResult | SearchJobResult): Promise<boolean>;
  fail(job: Job, code: JobCode, message: string, retryAfterSeconds?: number | null): Promise<string | null>;
}

const WORKER = 'edge';
const LEASE_SECONDS = 60;
class QueueProblem extends Error {
  constructor(readonly status: number) {
    super(`The job queue answered with ${status || 'nothing'}.`);
  }
}

export function createQueue(base: string, key: string, request: typeof fetch = (...a) => fetch(...a)): Queue {
  async function once<T>(name: string, body: Record<string, unknown>): Promise<T> {
    let r: Response;
    try {
      r = await request(`${base.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
        // The older kind of key is a token and has to be sent twice.
        method: 'POST', headers: { 'content-type': 'application/json', apikey: key, ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new QueueProblem(0);
    }
    if (!r.ok) {
      void r.body?.cancel();
      throw new QueueProblem(r.status);
    }
    return (await r.json()) as T;
  }
  /** The lease makes a second call harmless, and losing a finished page to one broken connection would be a waste. */
  const twice = <T>(name: string, body: Record<string, unknown>): Promise<T> => once<T>(name, body).catch((error: QueueProblem) => {
    if (error.status && error.status < 500) throw error;
    return once<T>(name, body);
  });
  const held = (job: Job) => ({ p_job: job.id, p_lease: job.lease });
  /** Jobs whose progress the database cannot keep, so it is asked once for each job and not for each page. */
  const without = new WeakSet<Job>();

  const queue: Queue = {
    claim: (id) => once('claim_job', { p_job: id, p_worker: WORKER, p_lease_seconds: LEASE_SECONDS }),
    beat: (job, message) => once('heartbeat_job', { ...held(job), p_message: message ?? null, p_lease_seconds: LEASE_SECONDS }),
    async progress(job, result, message) {
      if (without.has(job)) return queue.beat(job, message);
      try {
        return await once('progress_job', { ...held(job), p_result: result, p_message: message, p_lease_seconds: LEASE_SECONDS });
      } catch (error) {
        // A database without this function still gets the whole result at the end.
        if (!(error instanceof QueueProblem) || error.status !== 404) throw error;
        without.add(job);
        return queue.beat(job, message);
      }
    },
    complete: (job, result) => twice('complete_job', { ...held(job), p_result: result }),
    fail: (job, code, message, retryAfterSeconds) => twice('fail_job', { ...held(job), p_code: code, p_message: message, p_retry_after_seconds: retryAfterSeconds ?? null }),
  };
  return queue;
}
