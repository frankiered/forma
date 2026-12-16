// Lets the Python worker read pages with the same code as everything else. One JSON request on stdin, one JSON answer on stdout.
// npx tsx scripts/edge/parse-cli.ts
import { z } from 'zod';
import { adapterFor } from '@/retailers';
import { checkAddress } from '@/server/net/check';
import { FetchProblem } from '@/server/net/problem';
import { readSources } from '../../supabase/functions/retrieve/read';

const Request = z.discriminatedUnion('op', [
  /** What a browser has to do on this page. */
  z.strictObject({ op: z.literal('plan'), url: z.string().max(4000) }),
  z.strictObject({
    op: z.literal('parse'), url: z.string().max(4000), sharedUrl: z.string().max(4000).nullish(),
    sources: z.array(z.strictObject({ url: z.string(), text: z.string(), kind: z.enum(['page', 'data', 'panel']) })).min(1).max(20),
  }),
]);

function answer(request: z.infer<typeof Request>) {
  try {
    if (request.op === 'parse') return readSources(request.url, request.sources, request);
    const url = checkAddress(request.url);
    const adapter = adapterFor(url);
    return { ok: true, url: adapter.canonical(url), steps: adapter.browser ?? null };
  } catch (error) {
    // Any other reason could hold page text, so it is not repeated.
    if (error instanceof FetchProblem) return { ok: false, code: 'not_a_product', message: error.message };
    return { ok: false, code: 'failed', message: 'Something went wrong while reading the page. You can open the page yourself and share it.' };
  }
}

async function main(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  let request: z.infer<typeof Request>;
  try {
    request = Request.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    console.error('The request on stdin could not be read.');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(JSON.stringify(answer(request)));
}
void main();
