/**
 * Asks the online reader for the parts of one search, as the reader does itself, and shows how long each store takes and which worker did it.
 *
 *   npx tsx scripts/check-live-parts.mts <secrets file> "navy heavyweight t-shirt" [parts at once] [store id ...]
 *
 * It reads a few real pages at up to twelve shops, so use it sparingly. No account is needed.
 */
import { readFileSync } from 'node:fs';
import { STORE_MANIFESTS } from '../src/retailers/index';
import { planSearch } from '../src/server/search/plan';
import { forStores, parseRequest } from '../src/server/search/query';

const [path, text = 'navy heavyweight t-shirt', atOnce = '4', ...only] = process.argv.slice(2);
const s = JSON.parse(readFileSync(path!, 'utf8')) as { url: string; retrieveSecret: string };
const query = parseRequest(text);
const { ask } = planSearch(query, STORE_MANIFESTS);
const waiting = only.length ? only : [...ask];
const began = performance.now();
const at = () => ((performance.now() - began) / 1000).toFixed(1);
async function work(): Promise<void> {
  for (let id = waiting.shift(); id; id = waiting.shift()) {
    const from = at();
    const r = await fetch(`${s.url}/functions/v1/read-part`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forma-secret': s.retrieveSecret }, body: JSON.stringify({ part: { query: forStores(query), ask: [id], domains: [], services: false, pages: 3 } }) });
    const body = (await r.json().catch(() => ({}))) as { products?: unknown[]; unverified?: { reason: string }[]; messages?: string[]; dropped?: number; links?: number; about?: string; code?: string };
    console.log(`${id.padEnd(16)} ${from} to ${at()} s  ${r.status} ${body.code ?? ''} worker ${r.headers.get('x-worker') ?? '-'}  ${body.links ?? 0} links, ${body.products?.length ?? 0} pieces, ${body.dropped ?? 0} did not match, ${Math.round(JSON.stringify(body).length / 1024)} KB ${[body.about ?? '', ...(body.unverified ?? []).map((u) => u.reason), ...(body.messages ?? [])].filter(Boolean).join(' | ').slice(0, 160)}`);
  }
}
await Promise.all(Array.from({ length: Number(atOnce) }, work));
