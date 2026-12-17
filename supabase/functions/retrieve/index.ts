import { createHandler } from './handler';
import { createQueue } from './jobs';
import { leave, run, runPart, type PartOptions, type Running } from './run';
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

/**
 * Sends one part of a search to `read-part`, which is this same code under another name. The platform lets one worker answer several requests,
 * and stops it when they have used up its time. Under their own name, the pages of twelve stores can never take the search itself down with them.
 */
async function elsewhere(part: Part, signal: AbortSignal): Promise<PartResult> {
  for (let last = false; ; last = true) {
    const r = await fetch(`${project}/functions/v1/read-part`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forma-secret': secret }, body: JSON.stringify({ part }), signal });
    if (r.ok) return (await r.json()) as PartResult;
    await r.body?.cancel();
    // A stopped worker answers with 5xx. The next request gets a fresh one.
    if (last || r.status < 500) throw new Error(`A part of a search ended with ${r.status}.`);
  }
}
const running: Running = new Map();
/** Names this worker, to see how the platform spreads the work. */
const worker = crypto.randomUUID().slice(0, 8);

addEventListener('beforeunload', () => void leave(queue, running));

Deno.serve(createHandler({
  secret, worker,
  part: (part) => runPart(part, new AbortController().signal, options),
  start(jobId) {
    const work = run(jobId, queue, { ...options, running, elsewhere }).then((end) => console.log(`${jobId.slice(0, 8)} ${end}`), () => console.error(`${jobId.slice(0, 8)} the queue could not be reached`));
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work);
  },
  async check() {
    const works = (p: Promise<unknown>) => p.then(() => true, () => false);
    const [names, database] = await Promise.all([works(Deno.resolveDns('example.com', 'A')), works(queue.claim('00000000-0000-0000-0000-000000000000'))]);
    return { ok: names && database, names, database };
  },
}));
