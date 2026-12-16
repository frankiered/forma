import { webSearch, type SearchProvider } from '@/server/search/providers';
import type { SearchJobResult } from '@/server/services/ports';
import type { Job, Queue } from './jobs';
import { createEdgeNet, type EdgeNet, type EdgeOptions } from './net';
import { readPage } from './read';
import { search, searchPart, type Part, type PartResult } from './search';

const BEAT_MS = 20_000;
/** Longer than a slow shop needs, and well within the time the platform gives a request. */
const PART_MS = 45_000;
/** Reading takes up to a third of a second and 70 MB of memory for each megabyte, and a function has 2 s and 256 MB. A page of 3 MB fits, one of 6 MB does not. See docs/operations/limits.md. */
const PAGE_BYTES = 4_000_000;
const SEARCH_BYTES = 4_000_000;

export interface PartOptions { makeNet?: (o: EdgeOptions) => EdgeNet; tavilyKey?: string; request?: typeof fetch }
export interface RunOptions extends PartOptions {
  beatMs?: number; running?: Running;
  /** Does one part of a search in a request of its own. Without it, everything happens here. */
  elsewhere?(part: Part, signal: AbortSignal): Promise<PartResult>;
}
/** The jobs in hand, with what each search has found so far. */
export type Running = Map<Job, SearchJobResult>;
const NOTHING: SearchJobResult = { products: [], unverified: [], messages: [] };

/** One store of a search. It knows no job, so it can be done by any copy of this function. */
export async function runPart(part: Part, signal: AbortSignal, o: PartOptions = {}, found?: (soFar: PartResult, message: string) => Promise<void>): Promise<PartResult> {
  const net = (o.makeNet ?? createEdgeNet)({ signal, budgetBytes: SEARCH_BYTES });
  const { providers } = part.services && o.tavilyKey ? await webSearch({ tavilyKey: o.tavilyKey }, o.request ?? fetch) : { providers: [] as SearchProvider[] };
  return searchPart(part, { net, providers, signal, found });
}

/** Takes one job from the queue to its end. Returns a line for the log: never an address, and the shop's name only when its page had no product. */
export async function run(id: string, queue: Queue, o: RunOptions = {}): Promise<string> {
  const job = await queue.claim(id);
  if (!job) return 'nothing to do';
  const stop = new AbortController();
  o.running?.set(job, NOTHING);
  // A heartbeat that cannot be sent says nothing. Only a clear no stops the work.
  const beat = setInterval(() => void queue.beat(job).then((ours) => ours || stop.abort(), () => undefined), o.beatMs ?? BEAT_MS);
  try {
    if (job.kind === 'search') {
      const { query, plan } = job.payload;
      const result = await search(query, plan ?? { ask: job.payload.stores ?? [], openAtStore: [], domains: [], messages: [] }, {
        services: !!o.tavilyKey, signal: stop.signal,
        // A single part has progress to show, so it stays here. With several, each gets its own time and memory.
        part: (p, found) => (found || !o.elsewhere ? runPart(p, stop.signal, o, found) : o.elsewhere(p, AbortSignal.any([stop.signal, AbortSignal.timeout(PART_MS)]))),
        found: async (soFar, message) => {
          o.running?.set(job, soFar);
          if (!(await queue.progress(job, soFar, message).catch(() => true))) stop.abort();
        },
      });
      if (stop.signal.aborted) return 'stopped';
      return (await queue.complete(job, result)) ? 'done' : 'stopped';
    }
    if (!job.url) return `failed: ${await queue.fail(job, 'not_a_product', 'That job has no address to read.')}`;
    const net = (o.makeNet ?? createEdgeNet)({ signal: stop.signal, budgetBytes: PAGE_BYTES });
    const outcome = await readPage(net, job.url, job.payload);
    if (stop.signal.aborted) return 'stopped';
    if (outcome.ok) return (await queue.complete(job, outcome.result)) ? 'done' : 'stopped';
    await queue.fail(job, outcome.code, outcome.message, outcome.code === 'rate_limited' ? net.waitSeconds : null);
    return `ended: ${outcome.code}${outcome.about ? ` ${outcome.about}` : ''}`;
  } catch {
    // A mistake in a reader. The reason could hold page text, so it is not kept.
    await queue.fail(job, 'failed', 'Something went wrong while reading the page. You can open the page yourself and share it.').catch(() => null);
    return 'ended: failed';
  } finally {
    clearInterval(beat);
    o.running?.delete(job);
  }
}

/**
 * The platform warns before it ends a worker that used up its time. One worker does several jobs, so the page in hand need not be the heavy one:
 * the queue gives it one more try in a fresh worker. A search keeps what it found.
 */
export async function leave(queue: Queue, running: Running): Promise<void> {
  await Promise.allSettled([...running].map(([job, soFar]) => {
    const found = soFar.products.length + soFar.unverified.length > 0;
    if (job.kind === 'search' && (found || job.attempt > 1)) return queue.complete(job, { ...soFar, messages: [...soFar.messages, 'The search ran out of time, so some pages were not read.'] });
    if (job.attempt > 1) return queue.fail(job, 'needs_page', 'This page is too heavy to read automatically. Open the page yourself and share it.');
    return queue.fail(job, 'network', 'Reading was cut off, so it is tried once more.');
  }));
}
