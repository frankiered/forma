/**
 * Has the online reader read the stores' lists, the way the daily round does, and shows what each store gave and how long it took.
 *
 *   npx tsx scripts/check-live-lists.mts <secrets file> <garment, or "all"> [lists at once] [store id ...]
 *
 * It asks every store a few times, so use it sparingly: once after a change to a store's reader is enough. What it reads is kept for everyone.
 */
import { readFileSync } from 'node:fs';
import { CATEGORY_IDS, type CategoryId } from '../src/domain/categories';
import { storesWithLists } from '../src/server/search/catalog';

const [path, garment = 'all', atOnce = '4', ...only] = process.argv.slice(2);
const s = JSON.parse(readFileSync(path!, 'utf8')) as { url: string; retrieveSecret: string };
const began = performance.now();
const at = () => ((performance.now() - began) / 1000).toFixed(1);
let empty = 0;
// One garment after the other, so that no store gets two requests at once.
for (const g of garment === 'all' ? CATEGORY_IDS : [garment as CategoryId]) {
  const waiting = storesWithLists(g).filter((id) => !only.length || only.includes(id));
  console.log(`\n${g}`);
  const work = async (): Promise<void> => {
    for (let store = waiting.shift(); store; store = waiting.shift()) {
      const from = performance.now();
      const r = await fetch(`${s.url}/functions/v1/read-part`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forma-secret': s.retrieveSecret }, body: JSON.stringify({ part: { list: { store, garment: g } } }) });
      const body = (await r.json().catch(() => ({}))) as { kept?: number; messages?: string[]; about?: string; code?: string };
      if (!body.kept) empty++;
      console.log(`  ${store.padEnd(16)} ${String(body.kept ?? 0).padStart(4)} pieces  ${((performance.now() - from) / 1000).toFixed(1).padStart(5)} s  ${r.status === 200 ? '' : `${r.status} ${body.code ?? ''} `}${[...(body.messages ?? []), body.kept ? '' : body.about ?? ''].filter(Boolean).join(' | ').slice(0, 200)}`);
    }
  };
  await Promise.all(Array.from({ length: Number(atOnce) }, work));
}
console.log(`\n${at()} s in all, ${empty} lists were empty`);
