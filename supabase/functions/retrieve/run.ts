import type { CategoryId } from '@/domain/categories';
import { storeFor } from '@/retailers';
import { PAGES_SAY_MORE, storesWithLists } from '@/server/search/catalog';
import { webSearch, type SearchProvider } from '@/server/search/providers';
import type { SearchJobResult } from '@/server/services/ports';
import type { Catalog, Job, Queue } from './jobs';
import { createEdgeNet, type EdgeNet, type EdgeOptions } from './net';
import { readPage } from './read';
import { byStore, doPart, search, type Part, type PartResult } from './search';

const BEAT_MS = 20_000;
/** Longer than a slow shop needs, and well within the time the platform gives a request. */
const PART_MS = 45_000;
/** The round comes once a day, at a time that may shift by an hour. */
const REFRESH_HOURS = 20;
const REFRESHED_AT_ONCE = 6;
/** No new list is begun after this, so that the last ones end and the next request goes out before the platform's 150 s are over. */
const REFRESH_MS = 70_000;
/**
 * Functions that call each other share 30 calls in 60 seconds, counted over the whole chain. A garment needs one for each store and one to hand on.
 * So every garment gets a minute of its own, and two where more stores have it than fit in one. Nobody waits for the round.
 */
const TURN_MS = 62_000;
export const MOST_A_TURN = 27;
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

/** One part of a search. It knows no job, so any copy of this function can do it. */
export async function runPart(part: Part, catalog: Catalog, signal: AbortSignal, o: PartOptions = {}): Promise<PartResult> {
  const net = (o.makeNet ?? createEdgeNet)({ signal, budgetBytes: SEARCH_BYTES });
  const { providers } = 'words' in part && o.tavilyKey ? await webSearch({ tavilyKey: o.tavilyKey }, o.request ?? fetch) : { providers: [] as SearchProvider[] };
  return doPart(part, { net, catalog, providers, signal });
}

/** Takes one job from the queue to its end. Returns a line for the log: never an address, and the shop's name only when its page had no product. */
export async function run(id: string, queue: Queue & Catalog, o: RunOptions = {}): Promise<string> {
  const job = await queue.claim(id);
  if (!job) return 'nothing to do';
  const stop = new AbortController();
  o.running?.set(job, NOTHING);
  // A heartbeat that cannot be sent says nothing. Only a clear no stops the work.
  const beat = setInterval(() => void queue.beat(job).then((ours) => ours || stop.abort(), () => undefined), o.beatMs ?? BEAT_MS);
  try {
    if (job.kind === 'search') {
      const result = await search(job.payload, {
        signal: stop.signal,
        part: (p) => {
          const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(PART_MS)]);
          return (o.elsewhere ?? ((part, until) => runPart(part, queue, until, o)))(p, signal);
        },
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
 * the queue gives it one more try in a fresh worker. What a search has read is on the shelf already, so it ends there.
 */
export async function leave(queue: Queue, running: Running): Promise<void> {
  await Promise.allSettled([...running].map(([job, soFar]) => {
    if (job.kind === 'search') return queue.complete(job, { ...soFar, messages: [...soFar.messages, 'The search ran out of time, so some stores were not read. Search again to go on.'] });
    if (job.attempt > 1) return queue.fail(job, 'needs_page', 'This page is too heavy to read automatically. Open the page yourself and share it.');
    return queue.fail(job, 'network', 'Reading was cut off, so it is tried once more.');
  }));
}

/** For each round in hand, how to pass on what is left of it. */
export type Rounds = Set<() => Promise<void>>;
/**
 * The daily round: reads the lists of one garment that are getting old, then hands the next garment on. One after the other, so that no store
 * ever gets two requests at once. Nobody waits for it.
 */
export async function refresh(garments: CategoryId[], catalog: Catalog, o: { part(p: Part): Promise<PartResult>; next(garments: CategoryId[]): Promise<void>; /** Goes on with single pages once every list is read. */ pages?(): Promise<void>; untilMs?: number; turnMs?: number; rounds?: Rounds }): Promise<string> {
  const [garment, ...rest] = garments;
  if (!garment) return 'nothing to refresh';
  const [end, turn] = [Date.now() + (o.untilMs ?? REFRESH_MS), Date.now() + (o.turnMs ?? TURN_MS)];
  let waiting: string[] = [];
  let [read, tried, passed] = [0, 0, false];
  /** A store that was tried counts as recent, so the same garment never comes back for ever. */
  const passOn = async (everything = false): Promise<void> => {
    if (passed) return;
    passed = true;
    const left = everything || (waiting.length && tried) ? garments : rest;
    if (left.length) await o.next(left);
    else await o.pages?.();
  };
  const cutShort = () => passOn(true);
  o.rounds?.add(cutShort);
  try {
    const recent = await catalog.recent(garment, REFRESH_HOURS);
    waiting = storesWithLists(garment).filter((s) => !recent.includes(s));
    const total = waiting.length;
    const work = async (): Promise<void> => {
      while (!passed && tried < MOST_A_TURN) {
        const store = waiting.shift();
        if (!store) return;
        tried++;
        await o.part({ list: { store, garment } }).then((r) => void (r.kept && read++), () => undefined);
        if (Date.now() >= end) return;
      }
    };
    await Promise.all(Array.from({ length: REFRESHED_AT_ONCE }, work));
    return `${garment}: ${read} of ${total} lists`;
  } finally {
    // Whatever went wrong here, the other garments get their turn.
    if (tried && !passed && (rest.length || waiting.length)) await new Promise((done) => setTimeout(done, Math.max(0, turn - Date.now())));
    await passOn();
    o.rounds?.delete(cutShort);
  }
}

/** An hour of pages is about 240 of each store, so a store with a thousand pieces is read in four days. It is a guest there. */
export const MOST_PAGE_TURNS = 60;
const PAGES_A_TURN = 4;
/**
 * After the lists: each minute a few pages of every store that says only there how a piece measures. The pages of one store are one part, so that
 * they are opened one after the other. A store that says no is left alone until the next day.
 */
export async function readOn(turn: number, without: string[], catalog: Catalog, o: { part(p: Part): Promise<PartResult>; next(turn: number, without: string[]): Promise<void>; turnMs?: number }): Promise<string> {
  const end = Date.now() + (o.turnMs ?? TURN_MS);
  const urls = await catalog.nextPages(PAGES_SAY_MORE.filter((s) => !without.includes(s)), PAGES_A_TURN);
  if (!urls.length) return 'no pages left';
  const refused = new Set(without);
  const noes: string[] = [];
  let read = 0;
  await Promise.all(byStore(urls).map((pages) => o.part({ pages }).then((r) => {
    read += r.kept;
    if (!r.refused) return;
    const { id } = storeFor(new URL(pages[0]!))!;
    refused.add(id);
    noes.push(`, no from ${id}: ${r.refused}`);
  }, () => undefined)));
  if (turn + 1 < MOST_PAGE_TURNS) {
    await new Promise((done) => setTimeout(done, Math.max(0, end - Date.now())));
    await o.next(turn + 1, [...refused]);
  }
  return `${read} of ${urls.length} pages${noes.join('')}`;
}
