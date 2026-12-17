/**
 * Says what share of the stores' pieces gets an answer about the fit, on what it rests, and how long that takes. Nothing is asked of a store.
 *
 *   npx tsx scripts/check-fit-shelf.mts <folder with one .jsonl file per store> [garment] [--show <store>]
 *
 * Each line is a row of `shops.pieces`: { store, garment, url, piece, page, seen_at, page_at }. The person is invented.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { SETTINGS } from '../tests/fixtures/garments';
import { callOf, wearable } from '../src/server/services/search';
import { evaluateProduct } from '../src/server/services/analysis';
import type { Scoring } from '../src/server/services/predictions';
import { known } from '../src/server/search/catalog';

const [folder, ...rest] = process.argv.slice(2);
const show = rest.includes('--show') ? rest[rest.indexOf('--show') + 1] : undefined;
const garment = rest.find((x) => !x.startsWith('--') && x !== show);
const ctx: Scoring = {
  references: [], garments: [], usualSize: 'M', unit: 'cm', labelBody: { chestCm: 99, trouserWaistCm: 86, neckCm: 39 },
  body: { fullChestCm: 99, naturalWaistCm: 84, trouserWaistCm: 86, seatCm: 100, neckCm: 39, heightCm: 179 },
  settings: SETTINGS,
};

const rows = readdirSync(folder!).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(`${folder}/${f}`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Parameters<typeof known>[0] & { garment: string }))
  .filter((r) => !garment || r.garment === garment);
const products = rows.map((r) => ({ store: r.store, garment: r.garment, p: known(r) }));
const count = new Map<string, Record<string, number>>();
const add = (row: string, column: string) => { const c = count.get(row) ?? {}; c[column] = (c[column] ?? 0) + 1; count.set(row, c); };
let [slowest, silent] = [0, 0];
const began = performance.now();
for (const { store, garment: kind, p } of products) {
  const at = performance.now();
  const call = callOf(evaluateProduct(wearable(p), ctx), p.variants.filter((v) => v.availability === 'in_stock').map((v) => [v.size, v.length].filter(Boolean).join(' ')));
  slowest = Math.max(slowest, performance.now() - at);
  const answer = !call.fit ? 'nothing' : call.verdict === 'skip' ? 'no' : call.verdict === 'strong' ? 'strong' : call.fit.likelihood >= 0.6 ? 'likely' : call.fit.likelihood >= 0.4 ? 'may' : 'long shot';
  for (const row of [show ? store : kind, 'all']) { add(row, answer); add(row, `by ${call.fit?.basis ?? 'nothing'}`); }
  if (!call.fit) silent++;
  if (show === store) console.log(`${answer.padEnd(9)} ${(call.fit?.likelihood ?? 0).toFixed(2)} ${(call.fit?.size ?? '-').padEnd(9)} ${p.brand} ${p.title.slice(0, 60)} | ${call.fit?.why ?? ''}`);
}
const ms = performance.now() - began;
const again = performance.now();
for (const { p } of products) callOf(evaluateProduct(wearable(p), ctx), []);
console.table(Object.fromEntries(count));
console.log(`${products.length} pieces, ${silent} without an answer. First time ${Math.round(ms)} ms, slowest piece ${slowest.toFixed(1)} ms. Once everything about the pieces is known: ${Math.round(performance.now() - again)} ms.`);
