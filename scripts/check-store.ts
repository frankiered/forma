// Live check of one product page, through the shared worker queue and nothing else.
// npm run check:store -- <store id> <product url> [--browser] [--fresh] [--save]
// npm run check:store -- <store id> "linen t-shirt" --discover [--save]
// npm run check:store -- <store id> <garment, or all> --lists [--save]        garments: tshirt polo shirt knitwear jacket trousers jeans shorts
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readerOf, storeById, storeFor } from '@/retailers';
import type { ListedPiece, PageSource } from '@/retailers/contract';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net, type ProblemCode } from '@/server/net/problem';

const [id, raw, ...flags] = process.argv.slice(2);
const store = storeById(id ?? '');
if (!store || !raw) throw new Error('Use: npm run check:store -- <store id> <product url> [--browser] [--fresh] [--save]');
const [discover, lists] = [flags.includes('--discover'), flags.includes('--lists')];
const url = new URL(discover || lists ? store.home : raw);
if (storeFor(url)?.id !== store.id) throw new Error(`That address does not belong to ${store.id}. Run npm run registry if its hosts are new.`);
const adapter = readerOf(store);

function worker(command: 'get' | 'browser', address: string, extra: string[] = []): PageSource[] {
  const r = spawnSync('python', ['-m', 'forma_worker', command, address, ...extra, ...(flags.includes('--fresh') ? ['--fresh'] : [])], { cwd: 'worker', encoding: 'utf8', timeout: 900_000 });
  const line = JSON.parse(r.stdout.trim().split('\n').at(-1) || '{"ok":false,"code":"network","message":"The worker did not answer."}') as { ok: boolean; saved: string; code: ProblemCode; message: string };
  if (!line.ok) throw new FetchProblem(line.code, line.message);
  return (JSON.parse(readFileSync(line.saved, 'utf8')) as { sources: PageSource[] }).sources;
}
const net: Net = {
  get: async (address) => {
    const [s] = worker('get', address);
    return { url: s!.url, status: 200, contentType: 'text/html', text: s!.text, bytes: new TextEncoder().encode(s!.text), fetchedAt: new Date().toISOString() };
  },
};

async function main() {
  if (discover) return save(await find(raw!));
  if (lists) return save(await list(raw!));
  const address = adapter.canonical(url);
  const method = flags.includes('--browser') ? 'browser' : 'http';
  const at = new Date().toISOString();
  let record: Record<string, unknown>;
  try {
    let sources: PageSource[];
    if (method === 'browser') {
      const steps = path.join(mkdtempSync(path.join(tmpdir(), 'forma-')), 'steps.json');
      if (adapter.browser) writeFileSync(steps, JSON.stringify(adapter.browser));
      sources = worker('browser', address, adapter.browser ? ['--steps', steps] : []);
    } else if (adapter.read) sources = await adapter.read(net, address, {});
    else throw new Error('This adapter has no ordinary request path. Use --browser.');
    const p = adapter.parse(sources, address, at);
    record = {
      url: address, at, method, ok: !!p.title, title: p.title, brand: p.brand, category: p.category, composition: p.composition, hemType: p.hemType, condition: p.condition, styleCode: p.styleCode,
      colours: [...new Set(p.variants.map((v) => v.colour).filter(Boolean))].slice(0, 12), sizes: [...new Set(p.variants.map((v) => v.size).filter(Boolean))],
      prices: [...new Set(p.variants.map((v) => v.price).filter((x) => x !== null))].slice(0, 6), currency: p.currency, stockKnown: p.variants.some((v) => v.availability !== 'unknown'),
      measurements: p.measurements.slice(0, 60).map((m) => `${m.size} ${m.field} ${m.cm} cm (${m.method}, ${m.excerpt.slice(0, 60)})`), bodyChartSizes: [...new Set(p.bodyRanges.map((b) => b.size))], images: p.images?.length ?? Number(!!p.imageUrl), notes: p.notes, rejected: p.rejected.slice(0, 10),
    };
  } catch (error) {
    if (!(error instanceof FetchProblem)) throw error;
    record = { url: address, at, method, ok: false, code: error.code, message: error.message };
  }
  save(record);
}

async function find(words: string): Promise<Record<string, unknown>> {
  if (!adapter.discover) throw new Error('This adapter has no discover.');
  const seen = { url: url.href, at: new Date().toISOString(), method: 'http', query: words };
  try {
    const links = (await adapter.discover(net, parseRequest(words))).map((c) => c.url).slice(0, 20);
    return { ...seen, ok: links.length > 0, discovered: links };
  } catch (error) {
    if (!(error instanceof FetchProblem)) throw error;
    return { ...seen, ok: false, code: error.code, message: error.message, discovered: [] };
  }
}

/** Reads the store's own lists and says what is in them. An address that the store's reader would write differently is a mistake. */
async function list(wanted: string): Promise<Record<string, unknown>> {
  if (!adapter.lists) throw new Error('This adapter has no lists.');
  const seen = { url: url.href, at: new Date().toISOString(), method: 'http' };
  const [listed, problems]: [Record<string, number>, string[]] = [{}, []];
  let code: string | undefined;
  for (const garment of adapter.lists.categories.filter((c) => wanted === 'all' || c === wanted)) {
    try {
      const pieces = await adapter.lists.read(net, garment);
      listed[garment] = pieces.length;
      const share = (f: (p: ListedPiece) => boolean) => `${pieces.filter(f).length}`;
      console.log(`${garment}: ${pieces.length} pieces, ${share((p) => p.variants.some((v) => v.price !== null))} with a price, ${share((p) => p.variants.some((v) => v.size))} with sizes, ${share((p) => p.variants.some((v) => v.availability !== 'unknown'))} with stock, ${share((p) => p.variants.some((v) => v.colour))} with a color, ${share((p) => !!p.imageUrl)} with a picture, ${share((p) => !!p.composition)} with the fabric, ${Math.round(JSON.stringify(pieces).length / 1024)} KB`);
      for (const p of pieces.slice(0, 6)) console.log(`   ${p.title} | ${p.brand} | ${[...new Set(p.variants.map((v) => v.colour))].slice(0, 4).join(', ')} | ${p.currency} ${p.variants.find((v) => v.price !== null)?.price ?? 'no price'} | ${[...new Set(p.variants.map((v) => v.size))].slice(0, 8).join(' ')} | ${p.url}`);
      for (const p of pieces) {
        if (storeFor(new URL(p.url))?.id !== store!.id || adapter.canonical(new URL(p.url)) !== p.url) problems.push(`${garment}: ${p.url} is not the address that canonical gives`);
        if (p.category !== garment) problems.push(`${garment}: ${p.title} is filed as ${p.category}`);
      }
      if (new Set(pieces.map((p) => p.url)).size < pieces.length) problems.push(`${garment}: the same address twice`);
    } catch (error) {
      if (!(error instanceof FetchProblem)) throw error;
      code = error.code;
      problems.push(`${garment}: ${error.code} ${error.message}`);
    }
  }
  return { ...seen, ok: Object.values(listed).some((n) => n > 0), listed, ...(code ? { code } : {}), ...(problems.length ? { problems: problems.slice(0, 8) } : {}) };
}

function save(record: Record<string, unknown>) {
  console.log(JSON.stringify(record, null, 1));
  if (flags.includes('--save')) {
    const file = `src/retailers/stores/${store!.id}/evidence.json`;
    const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { checks: unknown[] }).checks : [];
    writeFileSync(file, `${JSON.stringify({ checks: [record, ...before].slice(0, 12) }, null, 1)}\n`);
  }
}
void main();
