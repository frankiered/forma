import { createHandler } from './handler';
import { createQueue } from './jobs';
import { leave, run, type Running } from './run';

/** Supabase gives every function its own address and keys. The newer keys arrive as a list by name. */
function databaseKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    if (keys.default) return keys.default;
  } catch { /* not a list, so the older key is used */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

const queue = createQueue(Deno.env.get('SUPABASE_URL') ?? '', databaseKey());
const running: Running = new Map();

addEventListener('beforeunload', () => void leave(queue, running));

Deno.serve(createHandler({
  secret: Deno.env.get('FORMA_RETRIEVE_SECRET') ?? '',
  start(jobId) {
    const work = run(jobId, queue, { running, tavilyKey: Deno.env.get('TAVILY_API_KEY') }).then((end) => console.log(`${jobId.slice(0, 8)} ${end}`), () => console.error(`${jobId.slice(0, 8)} the queue could not be reached`));
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work);
  },
  async check() {
    const works = (p: Promise<unknown>) => p.then(() => true, () => false);
    const [names, database] = await Promise.all([works(Deno.resolveDns('example.com', 'A')), works(queue.claim('00000000-0000-0000-0000-000000000000'))]);
    return { ok: names && database, names, database };
  },
}));
