import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { STORE_MANIFESTS } from '@/retailers';
import type { ListedPiece } from '@/retailers/contract';
import type { Db } from '@/server/db/db';
import type { ParsedProduct } from '@/server/import/types';
import { toRow } from '@/server/search/catalog';
import { cancelJob, finishJobs, getJob, importPage, jobsToAsk, listJobs, queueImport, queueRefresh, retryJob, tidy } from '@/server/services/jobs';
import { logOutcome } from '@/server/services/outcomes';
import { getPrediction } from '@/server/services/predictions';
import { getProduct, listProducts, removeProduct, saveImported, setMeasurements } from '@/server/services/products';
import { saveItem } from '@/server/services/saved';
import { getPreferences, updatePreferences } from '@/server/services/settings';
import { openTestDatabase, type Person, type TestDatabase } from './support/database';
import { IDEAL, entry, measured, page, rows, tee } from './support/things';

let database: TestDatabase;
let me: Person;
beforeAll(async () => { database = await openTestDatabase(); }, 60_000);
afterAll(() => database.close());
beforeEach(async () => { me = await database.person(); });

const URL_A = 'https://shop.example/tee';
const add = (url = URL_A, more = {}) => me.run((db) => queueImport(db, { url, via: 'paste', fresh: false, ...more }));
const look = (id: string) => me.run((db) => getJob(db, id));
const raw = async (id: string) => (await database.admin.query<Record<string, never>>('select * from app.jobs where id = $1', [id]))[0]!;

/** What the edge function does, with the same functions and the same role. */
const edge = {
  call: <T>(text: string, params: unknown[]) => database.as('service_role', null, async (db) => (await db.query<{ r: T }>(`select ${text} as r`, params))[0]!.r),
  claim: (id: string) => edge.call<{ lease: string; url: string; payload: object } | null>("public.claim_job($1, 'edge')", [id]),
  complete: (id: string, lease: string, result: object) => edge.call<boolean>('public.complete_job($1, $2, $3::jsonb)', [id, lease, JSON.stringify(result)]),
  fail: (id: string, lease: string, code: string, message = '') => edge.call<string>('public.fail_job($1, $2, $3, $4)', [id, lease, code, message]),
  /** From claim to result in one go. */
  async read(id: string, product: Partial<ParsedProduct> | object = {}, chosen: object | null = null) {
    const job = await edge.claim(id);
    expect(await edge.complete(id, job!.lease, { product: page(product), chosen })).toBe(true);
  },
};
const age = (id: string, column: string, by: string) => database.admin.query(`alter table app.jobs disable trigger a_touch`)
  .then(() => database.admin.query(`update app.jobs set ${column} = now() - $2::interval where id = $1`, [id, by])).then(() => database.admin.query('alter table app.jobs enable trigger a_touch'));

describe('a link that was just read', () => {
  test('is not called finished until its product is there', async () => {
    const { id } = await add();
    await edge.read(id);
    expect(await look(id)).toMatchObject({ status: 'running', productId: null });
    await me.run(finishJobs);
    expect(await look(id)).toMatchObject({ status: 'done', productId: expect.any(String) });
  });
});

describe('queueing a link', () => {
  test('takes tracking out of the address, and the same link twice is the same job', async () => {
    const first = await add(`${URL_A}?utm_source=mail#top`);
    expect(first).toMatchObject({ kind: 'import', status: 'queued', code: 'ok', url: URL_A, store: { id: 'generic', name: 'shop.example' }, productId: null, attempts: 0 });
    expect((await add(`${URL_A}?fbclid=abc`)).id).toBe(first.id);
    expect(await me.run((db) => listJobs(db))).toHaveLength(1);
  });
  test.each(['http://localhost/x', 'http://169.254.169.254/latest', 'file:///etc/passwd', 'https://user:word@shop.example/x', 'not an address'])('refuses %s', async (url) => {
    await expect(add(url)).rejects.toMatchObject({ code: 'invalid' });
  });
  test('asks for nothing about the person', async () => {
    const job = await edge.claim((await add()).id);
    expect(JSON.stringify(job)).not.toContain(me.claims.userId);
    expect(JSON.stringify(job)).not.toContain(me.claims.email);
  });
  test('a page that was read today is not read again, unless asked', async () => {
    const { id } = await add();
    await edge.read(id, { fetchedAt: new Date().toISOString() });
    await me.run(finishJobs);
    const again = await add();
    expect(again).toMatchObject({ id, status: 'done' });
    expect(again.productId).not.toBeNull();
    expect((await add(URL_A, { fresh: true })).status).toBe('queued');
  });
  test('in offline mode nothing is read', async () => {
    await me.run(async (db) => updatePreferences(db, { version: (await getPreferences(db)).version, offline: true }));
    const job = await add();
    expect(job).toMatchObject({ status: 'failed', code: 'paused' });
    expect(await me.run(jobsToAsk)).toEqual([]);
  });
  test('there is a limit to how many pages wait at once', async () => {
    for (let i = 0; i < 20; i++) await add(`${URL_A}/${i}`);
    await expect(add(`${URL_A}/more`)).rejects.toMatchObject({ code: 'rate_limited' });
  });
});

describe('a store that refuses tools', () => {
  const refusing = STORE_MANIFESTS.filter((m) => !m.retrieval.includes('http'));
  test('is answered with needs_page at once, and nobody is asked to fetch it', async () => {
    expect(refusing.length).toBeGreaterThan(0);
    for (const store of refusing) {
      const person = await database.person();
      const job = await person.run((db) => queueImport(db, { url: `https://${store.hosts[0]}/p/invented-tee`, via: 'share', fresh: false }));
      expect(job, store.id).toMatchObject({ status: 'failed', code: 'needs_page', store: { id: store.id, name: store.name } });
      expect(await person.run(jobsToAsk), store.id).toEqual([]);
      // A computer with a browser may only try where the store's own record says so.
      expect((await raw(job.id)).browser_ok, store.id).toBe(store.retrieval.includes('browser'));
    }
  }, 60_000);
  test('is offered to the browser at home when its record allows one, and to nobody else', async () => {
    await database.admin.query('delete from app.jobs');
    const { id } = await add('https://www.zara.com/us/en/invented-tee-p1.html');
    expect(await me.run(jobsToAsk)).toEqual([]);
    expect(await edge.call<object | null>("public.claim_browser_job('home')", [])).toMatchObject({ id, store: 'zara', url: 'https://www.zara.com/us/en/invented-tee-p1.html' });
  });
  test('is never offered to a browser when its record lists only the open page', async () => {
    await database.admin.query('delete from app.jobs');
    const store = STORE_MANIFESTS.find((m) => m.retrieval.join() === 'page')!;
    await add(`https://${store.hosts[0]}/p/invented-tee`);
    expect(await edge.call<object | null>("public.claim_browser_job('computer')", [])).toBeNull();
  });
  test('an unknown shop that refuses is not offered to a browser either', async () => {
    await database.admin.query('delete from app.jobs');
    const { id } = await add();
    await edge.fail(id, (await edge.claim(id))!.lease, 'needs_page', 'Refused.');
    expect((await raw(id)).browser_ok).toBe(false);
    expect(await edge.call<object | null>("public.claim_browser_job('computer')", [])).toBeNull();
  });
  test('keeps the same job when the link is shared again', async () => {
    const url = `https://${refusing[0]!.hosts[0]}/p/invented-tee`;
    expect((await add(url)).id).toBe((await add(url)).id);
  });
});

describe('a piece of a store that only opens in a browser', () => {
  const tee = 'https://www.zara.com/us/en/invented-tee-p09990001.html';
  const listed = (over: Partial<ListedPiece> = {}): ListedPiece => ({ url: tee, title: 'Invented Tee', brand: 'Zara', category: 'tshirt', imageUrl: null, currency: 'USD', condition: 'new', variants: [{ colour: 'White', size: '', price: 29.9, availability: 'in_stock' }], ...over });
  const shelve = (p: ListedPiece) => edge.call('public.save_list($1, $2, $3::jsonb, $4)', ['zara', 'tshirt', JSON.stringify([toRow(p, 0)]), '']);
  const forBrowser = () => edge.call<{ id: string; lease: string; kind: string } | null>("public.claim_browser_job('home')", []);
  beforeEach(async () => { await database.admin.query('delete from app.jobs'); await database.admin.query('delete from shops.pieces'); });

  test('opens at once with what the store’s list said', async () => {
    await shelve(listed());
    const job = await add(`${tee}?v1=3`);
    expect(job).toMatchObject({ status: 'done', code: 'ok', store: { id: 'zara' }, productId: expect.any(String) });
    const p = await me.run((db) => getProduct(db, job.productId!));
    expect(p).toMatchObject({ title: 'Invented Tee', brand: 'Zara', canonicalUrl: tee });
    expect(p.importNotes.notes.join(' ')).toMatch(/list does not name its sizes/i);
  });
  test('and its sizes follow when the computer at home has opened the page, also after it was opened again', async () => {
    await shelve(listed());
    const { productId } = await add(tee);
    await me.run(finishJobs);
    expect(await add(tee)).toMatchObject({ status: 'done', productId });
    const work = await forBrowser();
    expect(work).toMatchObject({ kind: 'refresh' });
    await edge.complete(work!.id, work!.lease, { product: page({ url: tee, retailer: 'zara', title: 'INVENTED TEE', variants: [{ colour: 'White', size: 'M', price: 29.9, currency: 'USD', availability: 'in_stock', note: '', url: tee }] }), chosen: null });
    await me.run(finishJobs);
    expect((await me.run((db) => getProduct(db, productId!))).sizes).toContain('M');
    expect(await forBrowser()).toBeNull();
  });
  test('is not opened again when the list already had sizes and numbers', async () => {
    await shelve(listed({ variants: [{ colour: 'White', size: 'M', price: 60, availability: 'in_stock' }], chart: { rows: [['Size', 'Chest/bust'], ['M', '104 cm']], about: 'Garment measurements. Contours are doubled.' } }));
    const { productId } = await add(tee);
    expect((await me.run((db) => getProduct(db, productId!))).resolved.M?.measurements.chest?.cm).toBe(52);
    expect(await forBrowser()).toBeNull();
  });
  test('that is on no list waits for the computer at home, and the same job becomes the piece', async () => {
    const job = await add(tee);
    expect(job).toMatchObject({ status: 'failed', code: 'needs_page', atHome: true });
    const work = await forBrowser();
    expect(work!.id).toBe(job.id);
    expect(await add('https://www.grailed.com/listings/1')).toMatchObject({ code: 'needs_page', atHome: false });
  });
  test('asking for a newer price takes the newest list', async () => {
    await shelve(listed());
    const { productId } = await add(tee);
    await shelve(listed({ variants: [{ colour: 'White', size: '', price: 19.9, availability: 'in_stock' }] }));
    expect(await me.run((db) => queueRefresh(db, productId!))).toMatchObject({ status: 'done', productId });
    expect((await me.run((db) => getProduct(db, productId!))).variants[0]!.price).toBe(19.9);
  });
});

describe('a finished job', () => {
  test('becomes a product once, and its large result is cleared in the same step', async () => {
    const { id } = await add();
    await edge.read(id, {}, { colour: 'Navy', size: 'M' });
    expect((await raw(id)).result).not.toBeNull();
    await me.run(finishJobs);
    const job = await look(id);
    expect(job).toMatchObject({ status: 'done', code: 'ok' });
    expect(await me.run((db) => getProduct(db, job.productId!))).toMatchObject({ title: 'Page tee', chosen: { colour: 'Navy', size: 'M' }, canonicalUrl: URL_A });
    expect(await raw(id)).toMatchObject({ result: null, applied_at: expect.any(String) });
    const { version } = await me.run((db) => getProduct(db, job.productId!));
    await me.run(finishJobs);
    expect((await me.run((db) => getProduct(db, job.productId!))).version).toBe(version);
    expect(await me.run(listProducts)).toHaveLength(1);
  });
  test('seen by two requests at once still makes one product', async () => {
    const { id } = await add();
    await edge.read(id);
    await Promise.all([me.run(finishJobs), me.run(finishJobs)]);
    expect(await me.run(listProducts)).toHaveLength(1);
  });
  test('keeps the result when applying it fails halfway, and the next request tries again', async () => {
    const { id } = await add();
    await edge.read(id);
    await expect(me.run(async (db) => {
      await finishJobs(db);
      throw new Error('The connection broke');
    })).rejects.toThrow();
    expect(await raw(id)).toMatchObject({ applied_at: null, result: expect.anything() });
    await me.run(finishJobs);
    expect(await me.run(listProducts)).toHaveLength(1);
  });
  test('that makes no sense fails by itself, and the others still arrive', async () => {
    const [bad, good] = [await add(`${URL_A}/bad`), await add(`${URL_A}/good`)];
    await edge.read(bad.id, { category: 'spaceship' });
    await edge.read(good.id, { url: `${URL_A}/good` });
    await me.run(finishJobs);
    expect(await look(bad.id)).toMatchObject({ status: 'failed', code: 'failed', productId: null });
    expect((await raw(bad.id)).result).toBeNull();
    expect((await look(good.id)).productId).not.toBeNull();
  });
  test('without a product on it says so', async () => {
    const { id } = await add();
    await edge.read(id, { title: '', retailer: '' });
    await me.run(finishJobs);
    expect(await look(id)).toMatchObject({ status: 'failed', code: 'not_a_product' });
  });
  test('script addresses on a page never become links', async () => {
    const { id } = await add();
    await edge.read(id, { imageUrl: 'javascript:alert(1)', images: ['data:text/html,x', 'https://pictures.example/1.jpg'], variants: [{ ...page().variants[0]!, url: 'javascript:alert(1)' }] });
    await me.run(finishJobs);
    const p = await me.run(async (db) => getProduct(db, (await getJob(db, id)).productId!));
    expect(p).toMatchObject({ imageUrl: null, images: ['https://pictures.example/1.jpg'], variants: [{ sourceUrl: '' }] });
  });
  test('never brings back a product that was deleted while its page was being read', async () => {
    const productId = await me.run((db) => saveImported(db, page()));
    const job = await me.run((db) => queueRefresh(db, productId));
    const { lease } = (await edge.claim(job.id))!;
    await me.run((db) => removeProduct(db, productId));
    await edge.complete(job.id, lease, { product: page(), chosen: null });
    await me.run(finishJobs);
    expect(await me.run(listProducts)).toEqual([]);
    expect(await look(job.id)).toMatchObject({ status: 'failed', code: 'not_found', productId: null });
  });
  test('gives saved sizes a new prediction when the numbers changed, and keeps the old one', async () => {
    const before = await me.run(async (db) => {
      const id = await saveImported(db, page());
      const s = await saveItem(db, { productId: id, size: 'M', colour: '', note: '' });
      return { id, prediction: (await db.query<{ p: string }>('select prediction_id as p from saved_items where id = $1', [s.id]))[0]!.p };
    });
    const job = await me.run((db) => queueRefresh(db, before.id));
    await edge.read(job.id, { measurements: [measured('chest', 58)] });
    await me.run(finishJobs);
    const now = await me.run(async (db) => ({ p: (await db.query<{ p: string }>('select prediction_id as p from saved_items'))[0]!.p, old: await getPrediction(db, before.prediction) }));
    expect(now.p).not.toBe(before.prediction);
    expect(now.old).not.toBeNull();
  });
  test('a refresh that lands on a new address still belongs to the same product', async () => {
    const productId = await me.run((db) => saveImported(db, page()));
    const job = await me.run((db) => queueRefresh(db, productId));
    await edge.read(job.id, { url: `${URL_A}-renamed`, title: 'Renamed tee' });
    await me.run(finishJobs);
    expect(await me.run(listProducts)).toMatchObject([{ id: productId, title: 'Renamed tee', canonicalUrl: URL_A }]);
  });
});

describe('asking the page reader', () => {
  const ask = () => me.run(jobsToAsk);
  test('happens once for each job, and again only when no answer came', async () => {
    const { id } = await add();
    expect(await ask()).toEqual([id]);
    expect(await ask()).toEqual([]);
    await age(id, 'asked_at', '20 seconds');
    expect(await ask()).toEqual([id]);
    // Taken now, so there is nothing to ask.
    await edge.claim(id);
    await age(id, 'asked_at', '20 seconds');
    expect(await ask()).toEqual([]);
  });
  test('stops after four asks without an answer, and says so', async () => {
    const { id } = await add();
    for (let i = 0; i < 4; i++) {
      expect(await ask()).toEqual([id]);
      await age(id, 'asked_at', '20 seconds');
    }
    expect(await ask()).toEqual([]);
    expect(await look(id)).toMatchObject({ status: 'failed', code: 'network', message: expect.stringMatching(/could not be reached/) });
  });
  test('a fourth page waits its turn without being given up', async () => {
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push((await add(`${URL_A}/${i}`)).id);
    expect(await ask()).toEqual(ids.slice(0, 3));
    for (const id of ids.slice(0, 3)) await edge.claim(id);
    for (let i = 0; i < 6; i++) expect(await ask()).toEqual([]);
    expect((await look(ids[3]!)).status).toBe('queued');
    await edge.fail(ids[0]!, String((await raw(ids[0]!)).lease), 'not_found');
    expect(await ask()).toEqual([ids[3]]);
  });
  test('a reader that vanished is replaced, at most three times in all', async () => {
    const { id } = await add();
    for (let i = 1; i <= 3; i++) {
      expect(await ask()).toEqual([id]);
      expect((await edge.claim(id))!).toMatchObject({ attempt: i });
      await age(id, 'lease_until', '1 second');
      await age(id, 'asked_at', '20 seconds');
    }
    expect(await ask()).toEqual([]);
    expect(await look(id)).toMatchObject({ status: 'failed', code: 'network', attempts: 3 });
  });
  test('a shop that asked for a pause gets it', async () => {
    const { id } = await add();
    await edge.fail(id, (await edge.claim(id))!.lease, 'rate_limited');
    expect(await look(id)).toMatchObject({ status: 'waiting', code: 'rate_limited', retryAt: expect.any(String) });
    expect(await ask()).toEqual([]);
    await age(id, 'retry_at', '1 second');
    expect(await ask()).toEqual([id]);
  });
});

describe('stopping and trying again', () => {
  test('a stopped job stays stopped, whatever the reader still sends', async () => {
    const { id } = await add();
    const { lease } = (await edge.claim(id))!;
    expect(await me.run((db) => cancelJob(db, id))).toMatchObject({ status: 'cancelled', code: 'cancelled' });
    expect(await edge.call<boolean>('public.heartbeat_job($1, $2)', [id, lease])).toBe(false);
    expect(await edge.complete(id, lease, { product: page(), chosen: null })).toBe(false);
    await me.run(finishJobs);
    expect(await me.run(listProducts)).toEqual([]);
  });
  test('a failed one can be tried again from the start', async () => {
    const { id } = await add();
    await edge.fail(id, (await edge.claim(id))!.lease, 'not_found', 'Gone.');
    expect(await me.run((db) => retryJob(db, id))).toMatchObject({ id, status: 'queued', code: 'ok', attempts: 0 });
    expect(await me.run(jobsToAsk)).toEqual([id]);
    await edge.read(id);
    await me.run(finishJobs);
    expect((await look(id)).productId).not.toBeNull();
  });
  test('trying again while a newer job reads the same page returns that one', async () => {
    const { id } = await add();
    await me.run((db) => cancelJob(db, id));
    const newer = await add();
    expect(newer.id).not.toBe(id);
    expect((await me.run((db) => retryJob(db, id))).id).toBe(newer.id);
  });
  test('trying again does not get past a store that refuses tools', async () => {
    const store = STORE_MANIFESTS.find((m) => !m.retrieval.includes('http'))!;
    const { id } = await add(`https://${store.hosts[0]}/p/invented-tee`);
    expect(await me.run((db) => retryJob(db, id))).toMatchObject({ status: 'failed', code: 'needs_page' });
    expect(await me.run(jobsToAsk)).toEqual([]);
  });
  test('a finished job cannot be stopped or repeated', async () => {
    const { id } = await add();
    await edge.read(id);
    await me.run(finishJobs);
    expect((await me.run((db) => cancelJob(db, id))).status).toBe('done');
    expect((await me.run((db) => retryJob(db, id))).status).toBe('done');
  });
});

describe('a page the person has open', () => {
  const html = `<html><head><title>Open tee</title><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: 'Open tee', brand: { name: 'Shop' }, offers: { '@type': 'Offer', price: '45.00', priceCurrency: 'USD', availability: 'https://schema.org/InStock' } })}</script></head><body><h1>Open tee</h1><p>100% cotton</p></body></html>`;
  const send = (over = {}) => me.run((db) => importPage(db, { url: URL_A, html, panels: [], via: 'share', ...over }));
  test('becomes a product without anything being fetched', async () => {
    const job = await send();
    expect(job).toMatchObject({ status: 'done', url: URL_A });
    expect(await me.run(jobsToAsk)).toEqual([]);
    expect(await me.run((db) => getProduct(db, job.productId!))).toMatchObject({ title: 'Open tee', brand: 'Shop' });
  });
  test('answers the job that was waiting for it', async () => {
    // A store that refuses tools and whose pages are read in the ordinary way.
    const store = STORE_MANIFESTS.find((m) => m.id === 'bloomingdales')!;
    const url = `https://${store.hosts[0]}/p/invented-tee`;
    const waiting = await add(url);
    expect(await send({ url })).toMatchObject({ id: waiting.id, status: 'done' });
  });
  test('that asks whether you are a person is not taken for a product', async () => {
    await expect(send({ html: `<html><title>Just a moment...</title><body>${'x'.repeat(60)}</body></html>` })).rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(/person/) });
  });
  test('without a product on it says so', async () => {
    expect(await send({ html: `<html><body><h1>Our story</h1>${'<p>Words</p>'.repeat(10)}</body></html>` })).toMatchObject({ status: 'failed', code: 'not_a_product', productId: null });
  });
});

describe('clearing away old rows', () => {
  const total = async (table: string, owner: string) => (await database.admin.query<{ n: number }>(`select count(*)::int as n from app.${table} where owner_id = $1`, [owner]))[0]!.n;
  /** One of everything that may go, and of everything that must stay. */
  async function fill(p: Person) {
    await p.run(async (db) => {
      const id = await tee(db);
      await setMeasurements(db, id, rows('M', IDEAL));
      await saveItem(db, { productId: id, size: 'M', colour: '', note: '' });
      await logOutcome(db, entry(id));
      await removeProduct(db, await tee(db, 'Deleted', null));
      await db.query("insert into searches (id, text, query) values ($1, 'navy tee', '{}')", [randomUUID()]);
      for (const [status, days] of [['done', 31], ['failed', 31], ['cancelled', 31], ['queued', 31], ['done', 29], ['failed', 1]] as const) await old(db, status, days);
      await old(db, 'done', 8, { product: {} });
      await old(db, 'done', 6, { product: {} });
      for (const days of [3, 1]) await db.query("insert into idempotency_keys (key, endpoint, body_hash, reply, created_at) values ($1, 'x', 'x', '{}', now() - make_interval(days => $2))", [randomUUID(), days]);
    });
  }
  const old = (db: Db, status: string, days: number, result: object | null = null) => db.query(
    `insert into jobs (kind, status, message, result, applied_at, created_at, updated_at) values ('import', $1, $2, $3::jsonb, ${result ? 'null' : 'now()'}, now() - make_interval(days => $4), now() - make_interval(days => $4))`, [status, `${status} ${days}`, result && JSON.stringify(result), days]);
  const tables = ['body_snapshots', 'products', 'product_measurements', 'predictions', 'saved_items', 'outcomes', 'deletions', 'searches', 'settings_versions', 'jobs', 'idempotency_keys'];
  const counts = async (p: Person) => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await total(t, p.claims.userId)])));

  test('removes finished jobs after 30 days, replies after 2 and unused results after 7, and nothing else', async () => {
    const other = await database.person();
    await fill(me);
    await fill(other);
    const [before, theirs] = [await counts(me), await counts(other)];
    expect(before).toMatchObject({ jobs: 8, idempotency_keys: 2, predictions: 1, outcomes: 1, deletions: 1, searches: 1 });
    await me.run(tidy);
    expect(await counts(me)).toEqual({ ...before, jobs: 5, idempotency_keys: 1 });
    const left = await database.admin.query<{ message: string; result: object | null; status: string }>('select message, result, status from app.jobs where owner_id = $1 order by seq', [me.claims.userId]);
    expect(left.map((j) => [j.status, j.result !== null])).toEqual([['queued', false], ['done', false], ['failed', false], ['failed', false], ['done', true]]);
    expect(left[3]!.message).toMatch(/not collected in time/);
    expect(await counts(other)).toEqual(theirs);
    await me.run(tidy);
    expect((await counts(me)).jobs).toBe(5);
  });
  test('open screens are not told about it', async () => {
    await fill(me);
    await database.admin.query('delete from realtime.messages');
    await me.run(tidy);
    expect(await database.admin.query('select 1 from realtime.messages')).toEqual([]);
  });
});
