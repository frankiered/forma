import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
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
let parts: { part: { list?: { store: string; garment: string }; pages?: string[] } }[] = [];
/** How many of those requests end because the platform stopped their worker. */
let cutOff = 0;
const pages = new Map<string, Page>();
const html = (body: string, status = 200, headers = {}): Page => (r) => r.writeHead(status, { 'content-type': 'text/html', ...headers }).end(body);
const json = (body: unknown) => html(JSON.stringify(body), 200, { 'content-type': 'application/json' });

const CASTS: Record<string, string> = { p_pieces: 'jsonb', p_page: 'jsonb', p_hours: 'integer', p_job: 'uuid', p_lease: 'uuid', p_result: 'jsonb', p_lease_seconds: 'integer', p_retry_after_seconds: 'integer' };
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
  const rows = await db.as('service_role', null, (d) => d.query<{ out: unknown }>(sql, keys.map((k) => (CASTS[k] === 'jsonb' && args[k] !== null ? JSON.stringify(args[k]) : args[k]))));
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
    if (url.href === `${PROJECT}/functions/v1/retrieve`) return handler(new Request(url, init));
    if (url.origin === PROJECT) return rpc(url.pathname.split('/').at(-1)!, init);
    return real(`http://127.0.0.1:${port}${url.pathname}${url.search}`, { ...init, headers: { ...(init.headers as Record<string, string>), 'x-test-host': url.host } });
  });
  const settings: Record<string, string> = { SUPABASE_URL: PROJECT, SUPABASE_SECRET_KEYS: JSON.stringify({ default: KEY }), SUPABASE_SERVICE_ROLE_KEY: 'old', FORMA_RETRIEVE_SECRET: SECRET, FORMA_ROUND_TURN_MS: '0' };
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
const pending = () => work;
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
    for (const body of [null, {}, { jobId: 'x' }, { jobId: "1' or 1=1" }, [], 'text', { jobId: 'x'.repeat(3000) }, { part: {} }, { part: { list: { store: 'jamesperse', garment: 'hats' } } }, { part: { pages: ['http://127.0.0.1/'] } }, { part: { pages: [] } }, { part: { list: { store: 'a', garment: 'polo' }, pages: ['https://a.example/'] } }]) expect((await ask(body)).status).toBe(400);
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
  const shop = 'www.jamesperse.com';
  const product = (title: string, over = {}) => ({ title, handle: title.toLowerCase().replaceAll(' ', '-'), product_type: 'Pants', body_html: '<p>100% cotton</p>', images: [{ src: 'https://cdn.example/a.jpg' }], options: [{ name: 'Color' }, { name: 'Size' }], variants: [{ option1: 'Navy', option2: '32', price: '120.00', available: true }], ...over });
  const collections = { trousers: ['mens-pants-denim', 'mens-pants-track-pants-joggers'], jacket: ['mens-jackets-outerwear'] };
  const sells = (garment: keyof typeof collections, ...products: object[]) => { for (const c of collections[garment]) pages.set(`${shop}/collections/${c}/products.json?limit=150`, json({ products })); };
  const work = (over: object = {}) => ({ garment: 'trousers', lists: ['jamesperse'], pages: [], ...over });
  const shelf = async () => (await db.admin.query<{ url: string; garment: string; price: string; piece: { title: string }; page: { title: string } | null; page_at: unknown }>('select * from shops.pieces order by place')).map((r) => ({ ...r, title: r.piece.title }));
  beforeEach(async () => {
    await db.admin.query('delete from shops.pieces');
    await db.admin.query('delete from shops.lists');
  });

  test('puts a store’s whole list on the shelf with one request for each collection', async () => {
    sells('trousers', product('Field Pant'), product('Golf Pant'), product('Field Jacket', { product_type: 'Outerwear' }));
    const row = await finish(await queue('search', null, work()));
    expect([row.status, row.result]).toEqual(['done', { products: [], unverified: [], messages: [] }]);
    expect(await shelf()).toMatchObject([{ title: 'Field Pant', garment: 'trousers', price: '120', url: `https://${shop}/products/field-pant` }, { title: 'Golf Pant' }]);
    expect(hits.filter((h) => h.includes('/collections/'))).toHaveLength(2);
    expect(parts).toEqual([{ part: { list: { store: 'jamesperse', garment: 'trousers' } } }]);
  }, 15_000);
  test('a store that fails is named, and what was known before stays', async () => {
    sells('trousers', product('Field Pant'));
    await finish(await queue('search', null, work()));
    for (const c of collections.trousers) pages.set(`${shop}/collections/${c}/products.json?limit=150`, html('no', 403));
    const row = await finish(await queue('search', null, work()));
    expect((row.result as SearchJobResult).messages).toEqual(['James Perse could not be read this time. What was known before is still shown.']);
    expect(await shelf()).toHaveLength(1);
    expect(await db.admin.query('select message from shops.lists')).toEqual([{ message: expect.stringContaining('does not let this tool read') }]);
  }, 15_000);
  test('when one of a store’s collections fails, what it held before stays and the list is not called fresh', async () => {
    sells('trousers', product('Field Pant'), product('Golf Pant'), product('Track Pant'));
    await finish(await queue('search', null, work()));
    sells('trousers', product('New Pant'), product('Field Pant'));
    pages.set(`${shop}/collections/${collections.trousers[1]}/products.json?limit=150`, html('broken', 500));
    await db.admin.query("update shops.lists set read_at = now() - interval '3 days'");
    await finish(await queue('search', null, work()));
    expect((await shelf()).map((p) => p.title).sort()).toEqual(['Field Pant', 'Golf Pant', 'New Pant', 'Track Pant']);
    expect(await db.admin.query("select read_at > now() - interval '1 day' as fresh, message <> '' as told from shops.lists")).toEqual([{ fresh: false, told: true }]);
  }, 15_000);
  test('the try is written down before the store is asked, so that a list that is too heavy is left in peace', async () => {
    sells('trousers', product('Field Pant'));
    const seen: unknown[] = [];
    const first = `${shop}/collections/${collections.trousers[0]}/products.json?limit=150`;
    const answer = pages.get(first)!;
    pages.set(first, async (r) => { seen.push(...(await db.admin.query("select store, tried_at > now() - interval '1 minute' as tried, read_at from shops.lists"))); answer(r); });
    await finish(await queue('search', null, work()));
    expect(seen).toEqual([{ store: 'jamesperse', tried: true, read_at: null }]);
  }, 15_000);
  test('a store whose worker was stopped gets one more try, and no third', async () => {
    sells('trousers', product('Field Pant'));
    cutOff = 1;
    await finish(await queue('search', null, work()));
    expect([parts.length, (await shelf()).length]).toEqual([2, 1]);
    parts = [];
    cutOff = 9;
    const row = await finish(await queue('search', null, work()));
    expect([row.status, parts.length]).toEqual(['done', 2]);
    expect((row.result as SearchJobResult).messages[0]).toContain('James Perse could not be read this time');
  }, 15_000);
  test('a store that does not let tools read, an unknown one, and a garment without a list cost nothing', async () => {
    const row = await finish(await queue('search', null, work({ lists: ['zara', 'nobody'] })));
    expect([row.status, hits, await shelf()]).toEqual(['done', [], []]);
  });
  test('an address that leads away from the store, or is no address, never gets on the shelf', async () => {
    sells('trousers', product('Good Pant'), product('Bad Pant', { handle: '../../evil' }), product('Odd Pant', { handle: 'x"onerror=1' }), product('Dear Pant', { images: [{ src: 'javascript:alert(1)' }], variants: [{ option1: '<b>Navy</b>', option2: '32', price: '-5', available: true }] }));
    await finish(await queue('search', null, work()));
    const kept = await shelf();
    expect(kept.map((p) => p.title)).toEqual(['Good Pant', 'Dear Pant']);
    expect(kept[1]!.piece).toMatchObject({ imageUrl: null, variants: [{ colour: 'Navy', price: null }] });
  }, 15_000);
  test('opens the pages it was given, and keeps the whole product beside its line in the list', async () => {
    sells('trousers', product('Field Pant'), product('Gone Pant'));
    await finish(await queue('search', null, work()));
    pages.set(`${shop}/products/field-pant.js`, json({ title: 'Field Pant', type: 'Pants', description: '100% cotton', options: [{ name: 'Size' }], variants: [{ id: 1, option1: '32', price: 12000, available: true }] }));
    pages.set(`${shop}/products/field-pant`, html('<script>Shopify.currency = {"active":"USD","rate":"1.0"};</script><h1>Field Pant</h1>'));
    parts = [];
    await finish(await queue('search', null, work({ lists: [], pages: [`https://${shop}/products/field-pant`, `https://${shop}/products/gone-pant`] })));
    const kept = await shelf();
    expect(kept.map((p) => [p.page?.title ?? null, p.page_at !== null])).toEqual([['Field Pant', true], [null, true]]);
    // Two pages of one store are one part, so the store never gets two requests at once.
    expect(parts).toHaveLength(1);
  }, 20_000);
  test('stops asking once the person cancels', async () => {
    sells('trousers', product('Field Pant'));
    const id = await queue('search', null, work({ lists: ['jamesperse', 'sunspel', 'vince', 'boggi', 'cuts', 'nn07', 'jcrew', 'alo', 'apc', 'uniqlo'] }));
    const first = pages.get(`${shop}/collections/mens-pants-denim/products.json?limit=150`)!;
    pages.set(`${shop}/collections/mens-pants-denim/products.json?limit=150`, async (r) => {
      await db.admin.query("update app.jobs set status = 'cancelled', code = 'cancelled', lease = null, lease_until = null where id = $1", [id]);
      first(r);
    });
    const row = await finish(id);
    // The work that was under way ends quietly, and does not call itself finished.
    expect(row.status).toBe('cancelled');
  }, 30_000);
  test('a search that uses up its time ends with what is on the shelf', async () => {
    let answer: (() => void) | undefined;
    pages.set(`${shop}/collections/mens-pants-denim/products.json?limit=150`, (r) => { answer = () => html('late')(r); });
    const id = await queue('search', null, work());
    await ask({ jobId: id });
    await vi.waitFor(() => expect(answer).toBeDefined(), 8000);
    leave!();
    await vi.waitFor(async () => expect((await look(id)).status).toBe('done'));
    answer!();
    await Promise.all(pending());
    expect(((await look(id)).result as SearchJobResult).messages.join(' ')).toContain('ran out of time');
  }, 15_000);

  describe('the daily round', () => {
    const round = async (garments: unknown) => {
      const r = await ask({ refresh: garments });
      // Each garment hands on to the next, so more work may appear while the first is awaited.
      for (let n = -1; n !== pending().length;) {
        n = pending().length;
        await Promise.all(pending());
      }
      return r.status;
    };
    test('reads every list that is getting old, one garment after the other, and leaves fresh ones alone', async () => {
      sells('trousers', product('Field Pant'));
      sells('jacket', product('Field Jacket', { product_type: 'Outerwear' }));
      expect(await round(['trousers', 'jacket'])).toBe(202);
      expect((await shelf()).map((p) => p.title).sort()).toEqual(['Field Jacket', 'Field Pant']);
      const asked = parts.filter((p) => p.part.list?.store === 'jamesperse').map((p) => p.part.list!.garment);
      expect(asked).toEqual(['trousers', 'jacket']);
      parts = [];
      await round(['trousers', 'jacket']);
      expect(parts.filter((p) => p.part.list?.store === 'jamesperse')).toEqual([]);
    }, 60_000);
    test('cannot go round for ever', async () => {
      expect((await ask({ refresh: ['trousers'], turn: 40 })).status).toBe(400);
      expect((await ask({ refresh: ['trousers'], turn: '1' })).status).toBe(400);
    });
    test('goes on with the pages that were never opened, and ends when there are none', async () => {
      for (const pages of [{ turn: 60, without: [] }, { turn: -1, without: [] }, { turn: 0 }, 'all', { turn: 0, without: [], more: 1 }]) expect((await ask({ pages })).status).toBe(400);
      expect((await ask({ pages: { turn: 0, without: ['marrkt', 'shopbop', 'endclothing'] } })).status).toBe(202);
      await Promise.all(pending());
    });
    test('refuses anything that is not a garment', async () => {
      for (const refresh of [[], ['hats'], 'tshirt', { a: 1 }, Array(20).fill('tshirt')]) expect((await ask({ refresh })).status).toBe(400);
    });
  });
});
