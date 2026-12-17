import type { CategoryId } from '@/domain/categories';
import { createHandler } from './handler';
import { createQueue } from './jobs';
import { leave, readOn, refresh, run, runPart, type PartOptions, type Rounds, type Running } from './run';
import type { Part, PartResult } from './search';

/** Supabase gives every function its own address and keys. The newer keys arrive as a list by name. */
function databaseKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    if (keys.default) return keys.default;
  } catch { /* not a list, so the older key is used */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

const project = Deno.env.get('SUPABASE_URL') ?? '';
const secret = Deno.env.get('FORMA_RETRIEVE_SECRET') ?? '';
const queue = createQueue(project, databaseKey());
const options: PartOptions = { tavilyKey: Deno.env.get('TAVILY_API_KEY') };

const ask = (name: string, body: object, signal: AbortSignal) => fetch(`${project}/functions/v1/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forma-secret': secret }, body: JSON.stringify(body), signal });
/**
 * Sends one part of a search to `read-part`, which is this same code under another name. The platform lets one worker answer several requests,
 * and stops it when they have used up its time. Under their own name, the pages of many stores can never take the search itself down with them.
 */
async function elsewhere(part: Part, signal: AbortSignal): Promise<PartResult> {
  for (let last = false; ; last = true) {
    const r = await ask('read-part', { part }, signal);
    if (r.ok) return (await r.json()) as PartResult;
    await r.body?.cancel();
    // A stopped worker answers with 5xx. The next request gets a fresh one.
    if (last || r.status < 500) throw new Error(`A part of a search ended with ${r.status}.`);
  }
}
/** The next minute of the daily round. A request that gets lost would leave the rest unread until tomorrow. */
async function handOn(what: { refresh: CategoryId[]; turn: number } | { pages: { turn: number; without: string[] } }): Promise<void> {
  for (let left = 3; left; left--) {
    const ok = await ask('retrieve', what, AbortSignal.timeout(10_000)).then(async (r) => { await r.body?.cancel(); return r.ok; }, () => false);
    if (ok) return;
    // Over the limit of calls, the window of a minute has to pass first.
    await new Promise((r) => setTimeout(r, 20_000));
  }
  console.error(`round could not hand on ${'refresh' in what ? what.refresh.join(', ') : 'its pages'}`);
}
const turnMs = Deno.env.get('FORMA_ROUND_TURN_MS') ? Number(Deno.env.get('FORMA_ROUND_TURN_MS')) : undefined;
const running: Running = new Map();
/** Names this worker, to see how the platform spreads the work. */
const worker = crypto.randomUUID().slice(0, 8);

const rounds: Rounds = new Set();

/** The platform says so before it ends a worker that has used up its time. A worker that passes on a round has done about thirty lists. */
addEventListener('beforeunload', () => {
  void leave(queue, running);
  for (const passOn of rounds) void passOn();
});

/** Goes on after the answer has been sent, and leaves one line in the log. */
function later(name: string, work: Promise<string>): void {
  const logged = work.then((end) => console.log(`${name} ${end}`), () => console.error(`${name} the database could not be reached`));
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(logged);
}

Deno.serve(createHandler({
  secret, worker,
  part: (part) => runPart(part, queue, new AbortController().signal, options),
  start: (jobId) => later(jobId.slice(0, 8), run(jobId, queue, { ...options, running, elsewhere })),
  refresh: (garments, turn) => later('round', refresh(garments, queue, {
    part: (part) => elsewhere(part, AbortSignal.timeout(50_000)),
    next: (left) => handOn({ refresh: left, turn: turn + 1 }), pages: () => handOn({ pages: { turn: 0, without: [] } }), rounds, turnMs,
  })),
  pages: (turn, without) => later('pages', readOn(turn, without, queue, {
    part: (part) => elsewhere(part, AbortSignal.timeout(50_000)), next: (n, left) => handOn({ pages: { turn: n, without: left } }), turnMs,
  })),
  async check() {
    const works = (p: Promise<unknown>) => p.then(() => true, () => false);
    const [names, database] = await Promise.all([works(Deno.resolveDns('example.com', 'A')), works(queue.claim('00000000-0000-0000-0000-000000000000'))]);
    return { ok: names && database, names, database };
  },
}));
