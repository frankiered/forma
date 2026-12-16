// Live check of one product page, through the shared worker queue and nothing else.
// npm run check:store -- <store id> <product url> [--browser] [--fresh] [--save]
// npm run check:store -- <store id> "linen t-shirt" --discover [--save]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readerOf, storeById, storeFor } from '@/retailers';
import type { PageSource } from '@/retailers/contract';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net, type ProblemCode } from '@/server/net/problem';

const [id, raw, ...flags] = process.argv.slice(2);
const store = storeById(id ?? '');
if (!store || !raw) throw new Error('Use: npm run check:store -- <store id> <product url> [--browser] [--fresh] [--save]');
const discover = flags.includes('--discover');
const url = new URL(discover ? store.home : raw);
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

function save(record: Record<string, unknown>) {
  console.log(JSON.stringify(record, null, 1));
  if (flags.includes('--save')) {
    const file = `src/retailers/stores/${store!.id}/evidence.json`;
    const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { checks: unknown[] }).checks : [];
    writeFileSync(file, `${JSON.stringify({ checks: [record, ...before].slice(0, 12) }, null, 1)}\n`);
  }
}
void main();
