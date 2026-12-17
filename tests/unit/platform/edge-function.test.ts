import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { parseRequest } from '@/server/search/query';
import type { PageResult, SearchJobResult } from '@/server/services/ports';
import { BOT_CHECK, genericPage } from '../../fixtures/retailers';
import { openTestDatabase, type Person, type TestDatabase } from '../services/support/database';

// The bundle that gets deployed, run in Node with a small stand-in for Deno, a pretend shop, and the real queue functions in PGlite.
const SECRET = 'invented-secret-for-tests-0123456789abcdef';
// Put together here, so no file holds anything that looks like a real key.
const KEY = ['sb', 'secret', 'invented_for_these_tests'].join('_');
const PROJECT = 'https://project.supabase.example';
interface Row { status: string; code: string; message: string; result: unknown; retry_at: Date | null; attempts: number }
type Page = (r: ServerResponse) => unknown;

let db: TestDatabase;
let owner: Person;
let shops: Server;
let folder: string;
let handler: (request: Request) => Promise<Response>;
let leave: (() => void) | undefined;
let work: Promise<unknown>[] = [];
let hits: string[] = [];
let calls: string[] = [];
let progress: SearchJobResult[] = [];
let keepsProgress = true;
let said: string[] = [];
/** What the function sent to itself. */
let parts: { part: { ask: string[]; pages: number } }[] = [];
/** How many of those requests end because the platform stopped their worker. */
let cutOff = 0;
const pages = new Map<string, Page>();
const html = (body: string, status = 200, headers = {}): Page => (r) => r.writeHead(status, { 'content-type': 'text/html', ...headers }).end(body);
const json = (body: unknown) => html(JSON.stringify(body), 200, { 'content-type': 'application/json' });

const CASTS: Record<string, string> = { p_job: 'uuid', p_lease: 'uuid', p_result: 'jsonb', p_lease_seconds: 'integer', p_retry_after_seconds: 'integer' };
/** Answers like Supabase's data API: named arguments in, one JSON value out, only for the key it knows. */
async function rpc(name: string, request: RequestInit): Promise<Response> {
  if (new Headers(request.headers).get('apikey') !== KEY) return Response.json({}, { status: 401 });
  const args = JSON.parse(String(request.body)) as Record<string, unknown>;
  calls.push(name);
  if (name === 'progress_job') {
    if (!keepsProgress) return Response.json({ code: 'PGRST202' }, { status: 404 });
    progress.push(args.p_result as SearchJobResult);
  }
  const keys = Object.keys(args);
  const sql = `select to_jsonb(public.${name}(${keys.map((k, i) => `${k} => $${i + 1}::${CASTS[k] ?? 'text'}`).join(', ')})) as out`;
  const rows = await db.as('service_role', null, (d) => d.query<{ out: unknown }>(sql, keys.map((k) => (k === 'p_result' ? JSON.stringify(args[k]) : args[k]))));
  return Response.json(rows[0]?.out ?? null);
}

beforeAll(async () => {
  db = await openTestDatabase();
  owner = await db.person();
  shops = createServer((req, res) => {
    const at = `${req.headers['x-test-host'] as string}${req.url}`;
    hits.push(at);
    (pages.get(at) ?? html('none', 404))(res);
  });
  await new Promise<void>((r) => shops.listen(0, '127.0.0.1', r));
  const { port } = shops.address() as AddressInfo;

  const real = globalThis.fetch;
  vi.stubGlobal('fetch', (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    if (url.href === `${PROJECT}/functions/v1/read-part`) {
      parts.push(JSON.parse(String(init.body)));
      if (cutOff-- > 0) return Promise.resolve(Response.json({ code: 'WORKER_LIMIT' }, { status: 546 }));
      return handler(new Request(url, init));
    }
    if (url.origin === PROJECT) return rpc(url.pathname.split('/').at(-1)!, init);
    return real(`http://127.0.0.1:${port}${url.pathname}${url.search}`, { ...init, headers: { ...(init.headers as Record<string, string>), 'x-test-host': url.host } });
  });
  const settings: Record<string, string> = { SUPABASE_URL: PROJECT, SUPABASE_SECRET_KEYS: JSON.stringify({ default: KEY }), SUPABASE_SERVICE_ROLE_KEY: 'old', FORMA_RETRIEVE_SECRET: SECRET };
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => settings[k] }, serve: (h: typeof handler) => { handler = h; },
    resolveDns: async (_host: string, type: string) => {
      if (type === 'AAAA') throw Object.assign(new Error('no records found'), { name: 'NotFound' });
      return ['93.184.216.34'];
    },
  });
  vi.stubGlobal('EdgeRuntime', { waitUntil: (p: Promise<unknown>) => work.push(p) });
  vi.stubGlobal('addEventListener', (name: string, f: () => void) => {
    if (name === 'beforeunload') leave = f;
  });
  vi.spyOn(console, 'log').mockImplementation((line: string) => void said.push(line));

  const { bundle } = (await import(pathToFileURL(path.resolve('scripts/edge/build.mjs')).href)) as { bundle(out: string): Promise<string> };
  // Beside the copy that gets deployed, which a test must never replace.
  const dist = path.resolve('supabase/functions/retrieve/dist');
  mkdirSync(dist, { recursive: true });
  folder = mkdtempSync(path.join(dist, 'test-'));
  await import(/* @vite-ignore */ pathToFileURL(await bundle(folder)).href);
}, 60_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  shops.closeAllConnections();
  shops.close();
  rmSync(folder, { recursive: true, force: true });
  await db.close();
});
beforeEach(() => {
  work = [];
  hits = [];
  calls = [];
  progress = [];
  keepsProgress = true;
  said = [];
  parts = [];
  cutOff = 0;
  pages.clear();
});
afterEach(async () => {
  await db.admin.query('delete from app.jobs');
});

const ask = (body: unknown, secret = SECRET, method = 'POST') => handler(new Request('https://f.example/retrieve', { method, headers: { 'x-forma-secret': secret }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }));
async function queue(kind: string, url: string | null, payload: object = {}): Promise<string> {
  const [row] = await db.admin.query<{ id: string }>('insert into app.jobs (owner_id, kind, url, payload) values ($1, $2, $3, $4) returning id', [owner.claims.userId, kind, url, JSON.stringify(payload)]);
  return row!.id;
}
const look = async (id: string) => (await db.admin.query<Row>('select status, code, message, result, retry_at, attempts from app.jobs where id = $1', [id]))[0]!;
async function finish(id: string): Promise<Row> {
  expect((await ask({ jobId: id })).status).toBe(202);
  await Promise.all(work);
  return look(id);
}
const ABOUT = `<title>About us</title><h1>About us</h1><p>${'We have made plain clothes since we began. '.repeat(20)}</p>`;
const tee = (name: string, more = {}) => genericPage('<h1>Tee</h1>', { name, ...more });

describe('who may call it', () => {
  test.each([[''], [SECRET.slice(0, -1)], [`${SECRET}x`], [SECRET.toUpperCase()]])('a wrong secret', async (secret) => expect((await ask({ jobId: crypto.randomUUID() }, secret)).status).toBe(401));
  test('other methods and bodies', async () => {
    expect((await ask(null, SECRET, 'GET')).status).toBe(405);
    for (const body of [null, {}, { jobId: 'x' }, { jobId: "1' or 1=1" }, [], 'text', { jobId: 'x'.repeat(3000) }, { part: {} }, { part: { query: {}, ask: ['a', 'b'], domains: [], services: false, pages: 3 } }]) expect((await ask(body)).status).toBe(400);
    expect((await ask({ jobId: 'x'.repeat(30_000) })).status).toBe(400);
    expect(work).toEqual([]);
  });
  test('a health check takes no job', async () => {
    expect(await (await ask({ check: true })).json()).toEqual({ ok: true, names: true, database: true });
  });
});

describe('importing a page', () => {
  test('answers at once, then stores the product on the job', async () => {
    pages.set('tees.example.com/tee', html(tee('Harbour Tee')));
    const row = await finish(await queue('import', 'https://tees.example.com/tee?utm_source=x'));
    expect([row.status, row.code, row.attempts]).toEqual(['done', 'ok', 1]);
    const { product, chosen } = row.result as PageResult;
    expect([product.title, product.retailer, product.url, chosen]).toEqual(['Harbour Tee', 'generic', 'https://tees.example.com/tee', null]);
    expect(hits).toEqual(['tees.example.com/robots.txt', 'tees.example.com/tee']);
    expect(calls).toEqual(['claim_job', 'complete_job']);
  });

  test('keeps the color and size that the shared link pointed at', async () => {
    const at = 'www.jamesperse.com/products/invented-tee';
    pages.set(`${at}.js`, json({ title: 'Invented Tee', vendor: 'James Perse', type: 'T-Shirt', options: [{ name: 'Color' }, { name: 'Size' }], variants: [{ id: 11, option1: 'Navy', option2: 'M', price: 9500, available: true }, { id: 12, option1: 'Navy', option2: 'L', price: 9500, available: false }] }));
    pages.set(at, html('<h1>Invented Tee</h1>'));
    const row = await finish(await queue('import', `https://${at}`, { sharedUrl: `https://${at}?variant=12` }));
    expect((row.result as PageResult | null)?.chosen, row.message).toEqual({ colour: 'Navy', size: 'L' });
  });

  test.each<[string, string, string, string, string[]]>([
    ['a refusal', 'https://no.example.com/tee', 'failed', 'blocked', ['no.example.com/robots.txt', 'no.example.com/tee']],
    ['a security check with status 200', 'https://check.example.com/tee', 'failed', 'blocked', ['check.example.com/robots.txt', 'check.example.com/tee']],
    ['the robots file', 'https://rules.example.com/tee', 'failed', 'robots', ['rules.example.com/robots.txt']],
    ['a page without a product', 'https://plain.example.com/about', 'failed', 'not_a_product', ['plain.example.com/robots.txt', 'plain.example.com/about']],
    ['a page that is gone', 'https://plain.example.com/gone', 'failed', 'not_found', ['plain.example.com/robots.txt', 'plain.example.com/gone']],
    ['a store that only shows its page to people', 'https://www.zara.com/us/en/invented-p01.html', 'failed', 'needs_page', []],
    ['a private address', 'https://10.0.0.1/tee', 'failed', 'not_a_product', []],
    // The queue tries this once more. The function itself does not.
    ['a broken shop', 'https://broken.example.com/tee', 'queued', 'network', ['broken.example.com/robots.txt', 'broken.example.com/tee']],
  ])('%s', async (_name, url, status, code, expected) => {
    pages.set('no.example.com/tee', html('no', 403));
    pages.set('check.example.com/tee', html(BOT_CHECK));
    pages.set('rules.example.com/robots.txt', html('User-agent: *\nDisallow: /'));
    pages.set('plain.example.com/about', html(ABOUT));
    pages.set('broken.example.com/tee', html('x', 500));
    const row = await finish(await queue('import', url));
    expect([row.status, row.code, row.result, hits]).toEqual([status, code, null, expected]);
    expect(row.message.length).toBeGreaterThan(20);
  });

  test.each<[string, string, string, string]>([
    ['an empty page', `<title>Shop</title><script>${'x'.repeat(90_000)}</script><div id="root"></div>`, 'needs_page', '"Shop"'],
    ['a security page without a known marker', `<title>Security check</title>${ABOUT}`, 'needs_page', '"Security check"'],
    ['an ordinary page', ABOUT, 'not_a_product', '"About us"'],
    ['a page without a title', ABOUT.replace('<title>About us</title>', ''), 'not_a_product', '""'],
  ])('%s without a product leaves its host, size and title in the log', async (_name, body, code, title) => {
    pages.set('tees.example.com/tee/jane-doe', html(body));
    const row = await finish(await queue('import', 'https://tees.example.com/tee/jane-doe', { sharedUrl: 'https://tees.example.com/tee/jane-doe?to=jane@example.com' }));
    expect([row.status, row.code]).toEqual(['failed', code]);
    expect(row.message).toMatch(code === 'needs_page' ? /Open the page yourself and share it/ : /Open the product itself/);
    expect(said).toEqual([expect.stringMatching(new RegExp(`^[0-9a-f]{8} ended: ${code} tees\\.example\\.com ${Math.round(body.length / 1024)} KB ${title}$`))]);
    expect(said[0]).not.toContain('jane');
  });

  test.each([[3_300_000, 'done', 'ok'], [4_100_000, 'failed', 'needs_page']])('a page of %i bytes', async (size, status, code) => {
    pages.set('tees.example.com/tee', html(`${tee('Harbour Tee')}<!--${'x'.repeat(size)}-->`));
    const row = await finish(await queue('import', 'https://tees.example.com/tee'));
    expect([row.status, row.code]).toEqual([status, code]);
  });

  test('a title cannot add lines to the log or fill it', async () => {
    pages.set('tees.example.com/tee', html(ABOUT.replace('About us</title>', `A\n12345678 done\u001b[2J ${'long '.repeat(50)}</title>`)));
    await finish(await queue('import', 'https://tees.example.com/tee'));
    expect(said[0]).not.toMatch(/[\u0000-\u001f]/);
    expect(said[0]!.length).toBeLessThan(160);
  });

  test('a shop that asks for fewer requests makes the job wait for as long as it asked', async () => {
    pages.set('busy.example.com/tee', html('slow', 429, { 'retry-after': '1200' }));
    const row = await finish(await queue('import', 'https://busy.example.com/tee'));
    expect([row.status, row.code]).toEqual(['waiting', 'rate_limited']);
    expect((new Date(row.retry_at!).getTime() - Date.now()) / 1000).toBeGreaterThan(1100);
  });

  test('two calls for one job do the work once', async () => {
    pages.set('tees.example.com/tee', html(tee('Harbour Tee')));
    const id = await queue('import', 'https://tees.example.com/tee');
    await Promise.all([ask({ jobId: id }), ask({ jobId: id })]);
    await Promise.all(work);
    expect(hits).toHaveLength(2);
    expect((await look(id)).attempts).toBe(1);
  });

  test('a job that was cancelled in the meantime keeps nothing', async () => {
    const id = await queue('import', 'https://tees.example.com/tee');
    pages.set('tees.example.com/tee', async (r) => {
      await db.admin.query("update app.jobs set status = 'cancelled', code = 'cancelled', lease = null, lease_until = null where id = $1", [id]);
      html(tee('Harbour Tee'))(r);
    });
    const row = await finish(id);
    expect([row.status, row.result]).toEqual(['cancelled', null]);
  });

  test('a page cut off by the platform gets one more try with a fresh worker, and then goes to the person', async () => {
    const id = await queue('import', 'https://tees.example.com/tee');
    for (const [status, code] of [['queued', 'network'], ['failed', 'needs_page']]) {
      let answer: (() => void) | undefined;
      pages.set('tees.example.com/tee', (r) => {
        answer = () => html('late')(r);
      });
      await ask({ jobId: id });
      await vi.waitFor(() => expect(answer).toBeDefined());
      leave!();
      await vi.waitFor(async () => expect((await look(id)).status).not.toBe('running'));
      answer!();
      await Promise.all(work);
      const row = await look(id);
      expect([row.status, row.code]).toEqual([status, code]);
    }
  });
});

describe('searching', () => {
  const query = { ...parseRequest('navy cotton tee'), clear: true };
  const plan = { ask: ['jamesperse'], openAtStore: [], domains: [], messages: [] };

  test('a store that refuses requests is not asked', async () => {
    const row = await finish(await queue('search', null, { query, plan: { ...plan, ask: ['zara'] } }));
    expect([row.status, row.result, hits]).toEqual(['done', { products: [], unverified: [], messages: [] }, []]);
  });

  const shop = 'www.jamesperse.com';
  const tees = (...names: string[]) => {
    pages.set(`${shop}/collections/mens-t-shirts/products.json?limit=30`, json({ products: names.map((n) => ({ handle: n, title: n })) }));
    for (const n of names) pages.set(`${shop}/products/${n}.js`, json({ title: `${n} Tee`, type: 'T-Shirt', description: '100% cotton', options: [{ name: 'Color' }, { name: 'Size' }], variants: [{ id: 1, option1: n.split('-')[0], option2: 'M', price: 9500, available: true }] }));
  };
  const titles = (r: unknown) => (r as SearchJobResult).products.map((p) => p.title);

  test('reads the pages, hands over what it has after each one, and scores nothing', async () => {
    tees('navy-one', 'red-two', 'navy-three', 'navy-four');
    pages.set(`${shop}/products/navy-three.js`, html('no', 403));
    const row = await finish(await queue('search', null, { query, plan }));
    const result = row.result as SearchJobResult;
    expect([row.status, titles(result).sort()]).toEqual(['done', ['navy-four Tee', 'navy-one Tee']]);
    expect(result.unverified).toEqual([{ url: `https://${shop}/products/navy-three`, title: 'navy-three', reason: expect.stringContaining('does not let this tool read') }]);
    expect(result.messages).toEqual(['1 page was read and did not match your filters.']);
    expect(Object.keys(result).sort()).toEqual(['messages', 'products', 'unverified']);
    expect(progress).toHaveLength(4);
    expect(progress.map((p) => p.products.length + p.unverified.length).at(-1)).toBe(3);
  }, 15_000);

  test('reads no more than eight pages, and works without the function that keeps progress', async () => {
    keepsProgress = false;
    tees(...Array.from({ length: 11 }, (_, i) => `navy-${i}`));
    const row = await finish(await queue('search', null, { query, plan }));
    expect(hits.filter((h) => h.endsWith('.js'))).toHaveLength(8);
    expect(titles(row.result)).toHaveLength(8);
    expect((row.result as SearchJobResult).messages).toEqual([]);
    expect(calls.filter((c) => c === 'progress_job')).toHaveLength(1);
    expect(row.message).not.toContain('went wrong');
  }, 30_000);

  test('several stores are asked in separate requests, and one that breaks costs only its own results', async () => {
    tees('navy-one', 'red-two', 'navy-three', 'navy-four', 'grey-five');
    const row = await finish(await queue('search', null, { query, plan: { ...plan, ask: ['jamesperse', 'buckmason'] } }));
    const result = row.result as SearchJobResult;
    expect(parts.map((p) => p.part.ask)).toEqual([['jamesperse'], ['buckmason']]);
    expect([row.status, titles(result).sort()]).toEqual(['done', ['navy-four Tee', 'navy-one Tee', 'navy-three Tee']]);
    expect(result.messages).toEqual([expect.stringContaining('Buck Mason could not be searched'), '2 pages were read and did not match your filters.']);
    expect(progress).toHaveLength(2);
  }, 20_000);
  test('a piece comes with its price and measurements, because its own page is read too', async () => {
    tees('navy-one');
    pages.set(`${shop}/products/navy-one`, html('<script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script><h1>navy-one Tee</h1>'));
    const row = await finish(await queue('search', null, { query, plan }));
    expect((row.result as SearchJobResult).products[0]!.variants[0]).toMatchObject({ price: 95, currency: 'USD' });
  }, 15_000);
  test('a store whose worker was stopped gets one more try, and no third', async () => {
    tees('navy-one');
    const two = { query, plan: { ...plan, ask: ['jamesperse', 'buckmason'] } };
    cutOff = 1;
    const row = await finish(await queue('search', null, two));
    expect(titles(row.result)).toEqual(['navy-one Tee']);
    expect(parts.map((p) => p.part.ask[0]).sort()).toEqual(['buckmason', 'jamesperse', 'jamesperse']);
    parts = [];
    cutOff = 9;
    const none = (await finish(await queue('search', null, two))).result as SearchJobResult;
    expect([none.products, none.messages.sort()]).toEqual([[], ['Buck Mason could not be searched this time.', 'James Perse could not be searched this time.']]);
    expect(parts).toHaveLength(4);
  }, 20_000);
  test('the navy pieces are opened before the others', async () => {
    tees('red-one', 'grey-two', 'olive-three', 'navy-four');
    await finish(await queue('search', null, { query, plan }));
    expect(hits.filter((h) => h.includes('/products/'))[0]).toContain('navy-four');
  }, 15_000);

  test('stops asking the shop once the person cancels', async () => {
    tees('navy-one', 'navy-two', 'navy-three', 'navy-four', 'navy-five', 'navy-six');
    const id = await queue('search', null, { query, plan });
    const first = pages.get(`${shop}/products/navy-one.js`)!;
    pages.set(`${shop}/products/navy-one.js`, async (r) => {
      await db.admin.query("update app.jobs set status = 'cancelled', code = 'cancelled', lease = null, lease_until = null where id = $1", [id]);
      first(r);
    });
    const row = await finish(id);
    expect([row.status, row.result]).toEqual(['cancelled', null]);
    expect(hits.filter((h) => h.endsWith('.js')).length).toBeLessThan(6);
  }, 15_000);

  test('a search cut off before it found anything is tried once more', async () => {
    let answer: (() => void) | undefined;
    pages.set(`${shop}/collections/mens-t-shirts/products.json?limit=30`, (r) => {
      answer = () => html('late')(r);
    });
    const id = await queue('search', null, { query, plan });
    await ask({ jobId: id });
    await vi.waitFor(() => expect(answer).toBeDefined(), 8000);
    leave!();
    await vi.waitFor(async () => expect((await look(id)).status).toBe('queued'));
    answer!();
    await Promise.all(work);
    expect((await look(id)).result).toBeNull();
  }, 15_000);

  test('a search that uses up its time keeps what it found', async () => {
    tees('navy-one', 'navy-two');
    let answer: (() => void) | undefined;
    pages.set(`${shop}/products/navy-two.js`, (r) => {
      answer = () => html('late')(r);
    });
    const id = await queue('search', null, { query, plan });
    await ask({ jobId: id });
    await vi.waitFor(() => expect(progress).toHaveLength(1), 8000);
    await vi.waitFor(() => expect(answer).toBeDefined(), 8000);
    leave!();
    await vi.waitFor(async () => expect((await look(id)).status).toBe('done'));
    answer!();
    await Promise.all(work);
    const row = await look(id);
    expect(titles(row.result)).toEqual(['navy-one Tee']);
    expect((row.result as SearchJobResult).messages).toContain('The search ran out of time, so some pages were not read.');
  }, 20_000);

  test('a store that cannot be searched is named, and the search still ends', async () => {
    const row = await finish(await queue('search', null, { query, plan }));
    expect(row.status).toBe('done');
    expect((row.result as SearchJobResult).messages.join(' ')).toContain('James Perse could not be searched.');
    expect(hits.length).toBeGreaterThan(0);
  });
});
