import type { CatalogRow } from '@/server/search/catalog';
import type { PageResult, SearchJobResult, SearchWork } from '@/server/services/ports';

/** The codes of the contract that a reader may end a job with. `network` and `failed` are tried once more by the queue. */
export type JobCode = 'needs_page' | 'blocked' | 'robots' | 'not_a_product' | 'not_found' | 'rate_limited' | 'network' | 'failed';
interface Taken { id: string; lease: string; url: string | null; attempt: number }
export type Job =
  | (Taken & { kind: 'import' | 'refresh'; payload: { fresh?: boolean; light?: boolean; sharedUrl?: string | null } })
  | (Taken & { kind: 'search'; payload: SearchWork });

/** The shelf of shop pieces that everyone shares, in supabase/migrations/20261217000600_shop_catalog.sql. */
export interface Catalog {
  /** Null when the store could not be read. What was known stays. */
  saveList(store: string, garment: string, rows: CatalogRow[] | null, message?: string): Promise<number>;
  savePage(url: string, product: PageResult['product'] | null): Promise<boolean>;
  /** Stores whose list of this garment was read in the last hours, or tried just now. */
  recent(garment: string, hours: number): Promise<string[]>;
  /** The next pages of these stores that are worth opening, at most so many of each. */
  nextPages(stores: string[], each: number): Promise<string[]>;
}
/** The functions in supabase/migrations/20261216000300_jobs.sql. Nothing else of the database can be reached from here. */
export interface Queue {
  claim(id: string): Promise<Job | null>;
  /** The next page that only a real browser may open. For the reader at home. */
  claimForBrowser(): Promise<Job | null>;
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

export function createQueue(base: string, key: string, request: typeof fetch = (...a) => fetch(...a)): Queue & Catalog {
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

  const queue: Queue & Catalog = {
    claim: (id) => once('claim_job', { p_job: id, p_worker: WORKER, p_lease_seconds: LEASE_SECONDS }),
    claimForBrowser: () => once('claim_browser_job', { p_worker: 'home', p_lease_seconds: LEASE_SECONDS }),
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
    saveList: (store, garment, rows, message = '') => twice('save_list', { p_store: store, p_garment: garment, p_pieces: rows, p_message: message }),
    savePage: (url, product) => twice('save_page', { p_url: url, p_page: product }),
    recent: (garment, hours) => once('recent_lists', { p_garment: garment, p_hours: hours }),
    nextPages: (stores, each) => once('next_pages', { p_stores: stores, p_each: each }),
  };
  return queue;
}
