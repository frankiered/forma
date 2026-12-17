/**
 * Builds what the garment model knows: `src/sizing/charts.generated.ts` and `src/sizing/model.generated.ts`.
 * `npx tsx scripts/build-sizing.mts <folder with samples> [<folder with the shelf>] [--check] [--full] [--worst]`
 * Samples are measured pieces, one JSON line each: store, brand, garment, title, fit words, and flat centimeters by size. The shelf adds the text of the same pieces.
 * One brand at a time is left out and guessed from the others, which sets the errors. `--check` prints how far those guesses are off. Without samples, the charts are built and the model is left alone.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { categoryField, categoryOf, CATEGORY_IDS, type CategoryId } from '../src/domain/categories';
import { isLoopField } from '../src/engine/units';
import type { Field } from '../src/engine/types';
import { STORE_MANIFESTS } from '../src/retailers';
import { parseChartFile } from '../src/sizing/charts.schema';
import { cutIn, ready, type Chart } from '../src/sizing/model.charts';
import { onLegs } from '../src/sizing/model.labels';
import { leaveOut, reportOn, trusted, trustOf, type Miss } from '../src/sizing/model.check';
import { learn, type Sample } from '../src/sizing/model.learn';
import { fitSigns } from '../src/sizing/words';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [samplesAt, shelfAt] = args.filter((a) => !a.startsWith('--'));
const lines = (file: string) => readFileSync(file, 'utf8').split('\n').filter((l) => l.trim());
const files = (folder: string, end: string) => (existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(end)).sort().map((f) => join(folder, f)) : []);
const around = (field: string): boolean => isLoopField(field as Field) || CATEGORY_IDS.some((c) => categoryField(c, field)?.loop);

// Charts --------------------------------------------------------------------------
const charts: Chart[] = [];
for (const file of files('src/sizing/charts', '.json')) {
  try {
    charts.push(...parseChartFile(JSON.parse(readFileSync(file, 'utf8'))).map((c) => ready(c, around)));
  } catch (e) {
    console.error(`LEFT OUT ${file}: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`);
    process.exitCode = 1;
  }
}

// Samples -------------------------------------------------------------------------
interface Line { store?: string; brand?: string; garment?: string; url?: string; title?: string; text?: string; composition?: string; fit?: string[]; cut?: string | null; sleeve?: string | null; condition?: string; used?: boolean; basis?: string; /** The shop worked the size out itself. */ estimated?: boolean; /** What is written inside, where the shop sells it under another size. */ label?: string; widths?: string; unit?: string; sizes?: unknown; /** Fields among the sizes whose points are not stated, or that were taken between other points. */ unsure?: unknown; aside?: unknown }
interface Listed { title: string; brand: string; text?: string; composition: string; condition?: string }
const store = new Map(STORE_MANIFESTS.map((m) => [m.id, m]));
const listed = new Map<string, Listed>();
if (shelfAt) for (const file of files(shelfAt, '.jsonl')) for (const l of lines(file)) { const r = JSON.parse(l) as { url: string; piece: Listed }; listed.set(r.url, r.piece); }

const FIELDS_KNOWN = new Set(CATEGORY_IDS.flatMap((c) => categoryOf(c).fields.map((f) => f.key)));
const unknown = new Set<string>();
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** `{ "M": { "chest": 54 } }` or `[{ "size": "M", "is": { "chest": 54 } }]`. Fields that the sample itself calls unsure are left out. */
function numbersOf(l: Line, at: string): Sample['sizes'] {
  const rows: [string, Record<string, unknown>][] = Array.isArray(l.sizes)
    ? l.sizes.map((s: unknown) => { if (!isObject(s) || typeof s.size !== 'string' || !isObject(s.is)) throw new Error(`${at}: this size cannot be read: ${JSON.stringify(s)}`); return [s.size, s.is]; })
    : Object.entries(isObject(l.sizes) ? l.sizes : (() => { throw new Error(`${at}: sizes are neither a list nor an object.`); })()).map(([size, is]) => { if (!isObject(is)) throw new Error(`${at}: size ${size} has no numbers by name: ${JSON.stringify(is)}`); return [size, is]; });
  const inches = l.unit === 'in';
  const not = new Set([l.unsure, l.aside].flatMap((v) => (Array.isArray(v) ? (v as string[]) : [])));
  return rows.flatMap(([size, is]) => {
    const numbers = Object.entries(is).flatMap(([field, v]): [string, number][] => {
      if (!FIELDS_KNOWN.has(field)) { unknown.add(field); return []; }
      if (not.has(field)) return [];
      const n = Array.isArray(v) ? ((v[0] as number) + (v[1] as number)) / 2 : v;
      if (n !== null && typeof n !== 'number') throw new Error(`${at}: ${size} ${field} is ${JSON.stringify(v)}`);
      return n ? [[field, (inches ? n * 2.54 : n) / (l.widths === 'around' && around(field) ? 2 : 1)]] : [];
    });
    return numbers.length ? [{ size: String(size), is: Object.fromEntries(numbers) }] : [];
  });
}
const samples: Sample[] = [];
const seen = new Set<string>();
const skipped: Record<string, number> = {};
const skip = (why: string) => { skipped[why] = (skipped[why] ?? 0) + 1; };
for (const file of samplesAt ? files(samplesAt, '.jsonl') : []) for (const raw of lines(file)) {
  const l = JSON.parse(raw) as Line;
  if (!l.sizes) { skip('no sizes'); continue; }
  const category = l.garment as CategoryId;
  if (!CATEGORY_IDS.includes(category)) { skip('another garment'); continue; }
  const sizes = numbersOf(l, `${basename(file)}: ${l.title ?? l.url}`);
  if (!sizes.length) { skip('no numbers'); continue; }
  if (l.estimated) { skip('with a size that the shop guessed'); continue; }
  // Marrkt sells trousers by the waist it measured. Only the label says what the maker called them.
  if (l.label && onLegs(category) && sizes.length === 1) sizes[0]!.size = l.label;
  const p = listed.get(l.url ?? '');
  const title = l.title ?? p?.title ?? '';
  const named = l.brand || p?.brand || store.get(l.store ?? '')?.name || l.store || '';
  // Nobody is called Vintage. Such pieces have nothing in common, so each is a brand of its own.
  const brand = /^(?:vintage|unbranded|unknown|no brand|other)$/i.test(named) ? `${named} ${samples.length}` : named;
  // The same piece in another color has the same numbers, and is not another piece.
  const same = JSON.stringify([brand.toLowerCase(), category, sizes, title.split(/ [-–|/] /)[0]!.toLowerCase()]);
  if (seen.has(same)) { skip('the same numbers again'); continue; }
  seen.add(same);
  const words = (l.fit ?? []).map(String);
  const signs = fitSigns({ title, text: l.text ?? p?.text ?? '', composition: l.composition ?? p?.composition ?? '', category, brand });
  const cut = signs.fit ?? [l.cut ?? '', ...words].map((w) => (w ? cutIn(w) : null)).find(Boolean) ?? null;
  samples.push({
    brand, store: l.store ?? '', category, title, sizes, signs: { ...signs, fit: cut, cropped: signs.cropped || words.some((w) => /\bcropped\b/i.test(w)), heard: [...new Set([...signs.heard, ...words, ...(l.cut ? [l.cut] : [])])] },
    ...(l.sleeve === 'long' || l.sleeve === 'short' || l.sleeve === 'none' ? { sleeves: l.sleeve } : {}),
    ...(l.used || (l.condition ?? p?.condition) === 'used' || store.get(l.store ?? '')?.condition === 'used' || l.basis === 'piece' ? { used: true } : {}),
  });
}

const tidy = (n: number) => Math.round(n * 1000) / 1000;
const write = (file: string, about: string, body: string) => writeFileSync(file, `// Made by \`scripts/build-sizing.mts\`. Do not edit.\n${about}\n${body}`);
const day = new Date().toISOString().slice(0, 10);
write('src/sizing/charts.generated.ts', `/** The size charts of \`src/sizing/charts\`, in centimeters with widths flat: the middle of each range and half of its width. */\nimport type { Chart } from './model.charts';\n`,
  `export const CHARTS: Chart[] = [\n${charts.map((c) => `  ${JSON.stringify(c)},`).join('\n')}\n];\n`);
console.log(`${charts.length} charts of ${new Set(charts.flatMap((c) => c.brands[0]!)).size} brands`);

let misses: Miss[] = [];
if (samples.length) {
  // What a brand's pieces measure, guessed without that brand, says how far the errors can be trusted. That takes half a minute, and is what makes them honest.
  const started = Date.now();
  misses = leaveOut(samples, charts);
  const learned = { ...learn(samples, charts, CATEGORY_IDS, STORE_MANIFESTS.filter((m) => m.condition === 'used').map((m) => m.id)), trust: trustOf(misses) };
  console.log(`${misses.length} guesses for brands that were left out, ${Math.round((Date.now() - started) / 1000)} s`);
  const json = (v: unknown) => JSON.stringify(v, (_, x: unknown) => (typeof x === 'number' ? tidy(x) : x));
  const part = (o: object, depth = 1): string => (depth ? `{\n${Object.entries(o).map(([k, v]) => `${'  '.repeat(3 - depth)}${JSON.stringify(k)}: ${v && typeof v === 'object' && !Array.isArray(v) ? part(v as object, depth - 1) : json(v)},`).join('\n')}\n${'  '.repeat(2 - depth)}}` : json(o));
  write('src/sizing/model.generated.ts', `/**\n * How garments are cut, learned on ${day} from ${samples.length} measured pieces of ${new Set(samples.map((s) => s.brand.toLowerCase())).size} brands and ${charts.length} size charts.\n * \`pieces: 0\` marks a line that stands on an assumption of \`model.assumed.ts\` alone. What the numbers mean is in \`model.core.ts\`.\n */\nimport type { Learned } from './model.core';\n`,
    `export const LEARNED: Learned = {\n  letters: ${part(learned.letters, 1)},\n  heed: ${json(learned.heed)},\n  lines: ${part(learned.lines, 2)},\n  together: ${part(learned.together, 1)},\n  houses: ${part(learned.houses, 1)},\n  usedStores: ${json(learned.usedStores)},\n  trust: ${part(learned.trust, 1)},\n};\n`);
  console.log(`${samples.length} pieces of ${new Set(samples.map((s) => s.brand.toLowerCase())).size} brands. Left out: ${Object.entries(skipped).map(([w, n]) => `${n} ${w}`).join(', ') || 'none'}`);
  if (unknown.size) console.log(`Not a measurement here: ${[...unknown].join(', ')}`);
  for (const c of CATEGORY_IDS) console.log(`  ${c.padEnd(9)} ${samples.filter((s) => s.category === c).length} pieces, ${new Set(samples.filter((s) => s.category === c).map((s) => s.brand)).size} brands`);
}

if (flags.has('--check') && samples.length) {
  const raw = misses;
  misses = trusted(raw);
  const show = (title: string, rows: ReturnType<typeof reportOn>) => {
    console.log(`\n${title}\n${'what'.padEnd(58)} pieces brands   bias  2/3 miss under  promised  inside`);
    for (const r of rows) console.log(`${r.key.padEnd(58)} ${String(r.pieces).padStart(6)} ${String(r.brands).padStart(6)} ${r.bias.toFixed(1).padStart(6)} ${r.typical.toFixed(1).padStart(15)} ${r.promised.toFixed(1).padStart(9)} ${`${Math.round(r.inside * 100)}%`.padStart(7)}`);
  };
  show('By what is known, before the errors were set right', reportOn(raw, (m) => m.asked));
  show('By what is known', reportOn(misses, (m) => m.asked));
  show('New and used', reportOn(misses, (m) => `${m.asked} / ${m.used ? 'used' : 'new'}`));
  show('By garment', reportOn(misses, (m) => `${m.asked} / ${m.category}`));
  if (flags.has('--worst')) for (const m of misses.filter((m) => m.asked !== 'label' && m.asked !== 'from one size').sort((a, b) => Math.abs(b.off / b.sd) - Math.abs(a.off / a.sd)).slice(0, 400)) console.log(`${(m.off / m.sd).toFixed(1).padStart(6)} ${m.off.toFixed(1).padStart(6)} ${m.asked} | ${m.brand} ${m.category} ${m.size} ${m.field} | ${m.title} | ${m.why}`);
  show('By measurement', reportOn(misses, (m) => (flags.has('--full') ? `${m.asked} / ${m.category} / ${m.field}` : `${m.asked} / ${m.field}`)));
}
