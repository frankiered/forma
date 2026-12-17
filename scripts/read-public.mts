/**
 * Reads public pages for research, one at a time for the whole computer, however many programs ask.
 *
 *   npx tsx scripts/read-public.mts <folder> <https address> [...]
 *
 * It follows robots.txt, waits between two pages of one host, keeps every page in the folder so that it is asked for once, and leaves a host alone for a day after a refusal.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createNet, FetchProblem } from '../src/server/net/net';

const [folder, ...urls] = process.argv.slice(2);
if (!folder || !urls.length) throw new Error('Name a folder and one or more addresses.');
mkdirSync(`${folder}/hosts`, { recursive: true });
const GAP_MS = 2500;
const net = createNet({ gapMs: GAP_MS, timeoutMs: 25_000 });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lock = `${folder}/turn`;
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  for (;;) {
    try { mkdirSync(lock); break; } catch {
      try { if (Date.now() - statSync(lock).mtimeMs > 90_000) rmSync(lock, { recursive: true, force: true }); } catch { /* Someone else let go of it. */ }
      await wait(150 + Math.random() * 200);
    }
  }
  try { return await work(); } finally { rmSync(lock, { recursive: true, force: true }); }
}
for (const url of urls) {
  const host = new URL(url).host;
  const name = `${host.replace(/[^\w.-]/g, '_')}-${createHash('sha1').update(url).digest('hex').slice(0, 10)}`;
  const page = `${folder}/${name}.txt`;
  if (existsSync(page)) { console.log(`kept  ${page}  ${url}`); continue; }
  const record = `${folder}/hosts/${host.replace(/[^\w.-]/g, '_')}.json`;
  const about = (): { last: number; refused?: number; why?: string } => { try { return JSON.parse(readFileSync(record, 'utf8')); } catch { return { last: 0 }; } };
  const { refused, why } = about();
  if (refused && Date.now() - refused < 86_400_000) { console.log(`LEFT ALONE  ${host} refused earlier: ${why}  ${url}`); continue; }
  await inTurn(async () => {
    const pause = about().last + GAP_MS - Date.now();
    if (pause > 0) await wait(pause);
    try {
      const r = await net.get(url, { maxBytes: 8_000_000, types: /^(text\/|application\/(.*json|.*xml|(x-)?javascript))/i });
      // Only pages and data come as text. A script is handed over as bytes.
      const text = r.text || new TextDecoder().decode(r.bytes);
      writeFileSync(page, text);
      writeFileSync(record, JSON.stringify({ last: Date.now() }));
      console.log(`read  ${page}  ${text.length} characters  ${r.url ?? url}`);
    } catch (e) {
      const code = e instanceof FetchProblem ? e.code : 'failed';
      const no = ['blocked', 'rate_limited'].includes(code);
      writeFileSync(record, JSON.stringify({ last: Date.now(), ...(no ? { refused: Date.now(), why: code } : {}) }));
      console.log(`${no ? 'REFUSED' : 'problem'}  ${code}: ${e instanceof Error ? e.message : e}  ${url}`);
    }
  });
}
