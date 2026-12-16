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

/** Sends one part of a search to another copy of this function, so that every store gets its own processor time and memory. */
async function elsewhere(part: Part, signal: AbortSignal): Promise<PartResult> {
  const r = await fetch(`${project}/functions/v1/retrieve`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forma-secret': secret }, body: JSON.stringify({ part }), signal });
  if (!r.ok) throw new Error(`A part of a search ended with ${r.status}.`);
  return (await r.json()) as PartResult;
}
const running: Running = new Map();

addEventListener('beforeunload', () => void leave(queue, running));

Deno.serve(createHandler({
  secret,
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
