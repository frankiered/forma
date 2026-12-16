import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { EndpointName, Input } from '@/contract/v1';
import example from '../../../seed/example-seed.json';
import { IDEAL, entry, measured, rows } from '../services/support/things';
import type { SignedIn } from './support/supabase';
import { openApp, type App } from './support/app';

let app: App;
let me: SignedIn;
vi.spyOn(console, 'error').mockImplementation(() => undefined);
beforeAll(async () => { app = await openApp(); }, 60_000);
afterAll(() => app.close());
let n = 0;
beforeEach(async () => {
  me = await app.supabase.signIn(`shopper-${++n}@example.test`);
  app.supabase.state.asked.length = 0;
  app.supabase.state.requests.length = 0;
});
const as = () => ({ as: me });
const link = () => `https://shop.example/tee-${randomUUID()}`;
const body = { label: 'Invented', measuredOn: '2026-01-05', notes: 'Kept', data: { context: { heightCm: 181.5, weightKg: 77.25 }, values: { chest: 101.5 }, pairs: {}, unknown: [] } };

describe('from a link to a saved piece', () => {
  test('imports, analyzes, saves and opens again', async () => {
    const url = link();
    const job = await app.ok('POST /imports', { url }, { ...as(), by: 'cookie' });
    expect(job).toMatchObject({ kind: 'import', status: 'queued', productId: null });
    expect(app.supabase.state.asked).toEqual([job.id]);
    expect((await app.ok('POST /imports', { url }, as())).id).toBe(job.id);

    await app.read(job.id, { url, title: 'Heavy tee', measurements: Object.entries(IDEAL).map(([f, cm]) => measured(f, cm)) });
    const done = await app.ok('GET /jobs/:id', {}, { ...as(), id: job.id });
    expect(done).toMatchObject({ status: 'done', code: 'ok' });
    const id = done.productId!;

    const product = await app.ok('GET /products/:id', {}, { ...as(), id });
    expect(product).toMatchObject({ title: 'Heavy tee', priceFrom: 40, colours: ['White', 'Navy'], stale: false });
    expect(product.analysis.sizes[0]!.fields.length).toBeGreaterThan(0);
    const saved = await app.ok('POST /saved', { productId: id, size: 'M', colour: 'Navy', note: 'For spring' }, as());
    expect((await app.ok('POST /saved', { productId: id, size: 'M', colour: 'Navy' }, as())).id).toBe(saved.id);

    // Another visit, with another session.
    const later = { as: await app.supabase.signIn(me.email) };
    const list = (await app.ok('GET /saved', {}, later)).items;
    expect(list).toMatchObject([{ id: saved.id, note: 'For spring', product: { id, title: 'Heavy tee' }, offer: { price: 40, availability: 'in_stock' } }]);
    expect((await app.ok('GET /products/:id', {}, { ...later, id })).analysis).toEqual(product.analysis);
    expect((await app.ok('GET /products', {}, later)).items.map((p) => p.id)).toEqual([id]);
  });
  test('only Supabase is ever asked, and no measurement goes along', async () => {
    await app.ok('POST /body', body, as());
    await app.ok('POST /imports', { url: link() }, as());
    const asked = app.supabase.state.requests.filter((r) => r.path.includes('/functions/'));
    expect(asked).toHaveLength(1);
    expect(Object.keys(JSON.parse(asked[0]!.body) as object)).toEqual(['jobId']);
    expect(asked[0]!.headers.get('authorization')).toBeNull();
    expect(app.supabase.state.requests.every((r) => !/181\.5|77\.25|101\.5/.test(r.body))).toBe(true);
  });
  test('a reader that is down costs nothing: the job waits and is asked for again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    app.supabase.state.down.add('/functions');
    const job = await app.ok('POST /imports', { url: link() }, as());
    app.supabase.state.down.clear();
    expect(job.status).toBe('queued');
    await app.database.admin.query("update app.jobs set asked_at = now() - interval '1 minute' where id = $1", [job.id]);
    await app.ok('GET /jobs', { active: 'true' }, as());
    expect(app.supabase.state.asked).toEqual([job.id]);
    warn.mockRestore();
  });
});

describe('the same key', () => {
  const make = (key: string, name: string, who = me) => app.call('POST /garments', { name, category: 'tshirt' }, { as: who, key });
  test('gets the first answer again, and the work is done once', async () => {
    const key = randomUUID();
    const [a, b] = [await make(key, 'Once'), await make(key, 'Once')];
    expect(b.body).toEqual(a.body);
    expect((await app.ok('GET /garments', {}, as())).items).toHaveLength(1);
  });
  test('with another body or another call is refused', async () => {
    const key = randomUUID();
    await make(key, 'First');
    expect((await make(key, 'Second')).status).toBe(400);
    expect((await app.call('POST /body', body, { as: me, key })).error.code).toBe('invalid');
    expect((await app.ok('GET /garments', {}, as())).items).toHaveLength(1);
  });
  test('of someone else says nothing about their answer', async () => {
    const key = randomUUID();
    await make(key, 'Mine');
    const other = await app.supabase.signIn(`other-${n}@example.test`);
    const r = await make(key, 'Mine', other);
    expect(r.status).toBe(200);
    expect((await app.ok('GET /garments', {}, as())).items[0]!.id).not.toBe(r.body.id);
  });
  test('can be used again after a failure', async () => {
    const key = randomUUID();
    expect((await app.call('POST /saved', { productId: randomUUID(), size: 'M' }, { as: me, key })).status).toBe(404);
    expect((await make(key, 'After')).status).toBe(200);
  });
  test('must be a UUID', async () => expect((await make('again', 'x')).status).toBe(400));
});

describe('a change of one field', () => {
  /** Everything except the version and the moment must stay as it was. */
  const rest = (o: object, changed: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !['version', 'updatedAt', ...changed].includes(k)));
  test('leaves the other preferences alone', async () => {
    let now = await app.ok('GET /preferences', {}, as());
    const changes = { unit: 'in', country: 'GB', currency: 'GBP', priceCap: 80, hem: 'curved', brands: ['Nowhere'], usualSize: 'L', minimalBranding: false, styleGoal: 'Plain', offline: true };
    expect(Object.keys(changes).sort()).toEqual(Object.keys(now).filter((k) => k !== 'version').sort());
    for (const [key, value] of Object.entries(changes)) {
      const next = await app.ok('PATCH /preferences', { version: now.version, [key]: value }, as());
      expect(next).toMatchObject({ [key]: value });
      expect(rest(next, [key]), key).toEqual(rest(now, [key]));
      now = next;
    }
  });
  test('leaves the rest of a body snapshot alone', async () => {
    const first = await app.ok('POST /body', body, as());
    const next = await app.ok('PATCH /body/:id', { version: first.version, label: 'Renamed' }, { ...as(), id: first.id });
    expect(next.label).toBe('Renamed');
    expect(rest(next, ['label'])).toEqual(rest(first, ['label']));
  });
  test('leaves the rest of a garment alone', async () => {
    const first = await app.ok('POST /garments', {
      name: 'Old tee', category: 'tshirt', brand: 'Nowhere', colour: 'White', labelSize: 'M', stretch: 'low', cut: 'unusual', hemType: 'straight', isReference: false, overall: 8, notes: 'Kept', feedback: { chest: 1 }, measurements: { chest: { originalValue: 20, originalUnit: 'in' } },
    }, as());
    expect(first.measurements).toHaveLength(1);
    for (const change of [{ notes: 'New' }, { overall: null }, { colour: '' }] as object[]) {
      const now = await app.ok('GET /garments/:id', {}, { ...as(), id: first.id });
      const next = await app.ok('PATCH /garments/:id', { version: now.version, ...change }, { ...as(), id: first.id });
      expect(next).toMatchObject(change);
      expect(rest(next, Object.keys(change))).toEqual(rest(now, Object.keys(change)));
    }
  });
  test('leaves the rest of a product alone', async () => {
    const first = await app.ok('POST /products', { title: 'Typed', category: 'tshirt', brand: 'Nowhere', composition: '100% cotton', stretch: 'low', cut: 'unusual', hemType: 'straight', notes: 'Kept' }, as());
    const next = await app.ok('PATCH /products/:id', { version: first.version, notes: 'New' }, { ...as(), id: first.id });
    expect(next.notes).toBe('New');
    expect(rest(next, ['notes', 'evidence'])).toEqual(rest(first, ['notes', 'evidence']));
  });
  test('leaves the rest of a saved piece alone', async () => {
    const job = await app.ok('POST /imports', { url: link() }, as());
    await app.read(job.id);
    const productId = (await app.ok('GET /jobs/:id', {}, { ...as(), id: job.id })).productId!;
    const first = await app.ok('POST /saved', { productId, size: 'M', colour: 'Navy', note: 'Kept' }, as());
    const next = await app.ok('PATCH /saved/:id', { version: first.version, colour: 'White' }, { ...as(), id: first.id });
    expect(next).toMatchObject({ size: 'M', colour: 'White', note: 'Kept' });
    const note = await app.ok('PATCH /saved/:id', { version: next.version, note: '' }, { ...as(), id: first.id });
    expect(note).toMatchObject({ size: 'M', colour: 'White', note: '' });
  });
});

describe('a change made from an old copy', () => {
  test('is refused with what is there now', async () => {
    const g = await app.ok('POST /garments', { name: 'Old', category: 'tshirt' }, as());
    const now = await app.ok('PATCH /garments/:id', { version: g.version, name: 'New' }, { ...as(), id: g.id });
    const late = await app.call('PATCH /garments/:id', { version: g.version, name: 'Late' }, { ...as(), id: g.id });
    expect([late.status, late.error.code]).toEqual([409, 'conflict']);
    expect(late.error.current).toEqual(now);
  });
  test('gets the current record in the same shape as reading it, whatever it is', async () => {
    const id = await app.product(me);
    const seen = async () => ({
      'PATCH /body/:id': (await app.ok('GET /body', {}, as())).items[0], 'PATCH /products/:id': await app.ok('GET /products/:id', {}, { ...as(), id }), 'PATCH /saved/:id': (await app.ok('GET /saved', {}, as())).items[0],
      'PATCH /preferences': await app.ok('GET /preferences', {}, as()), 'PUT /fit': (await app.ok('GET /fit', {}, as())).current,
    });
    await app.ok('POST /body', body, as());
    await app.ok('POST /saved', { productId: id, size: 'M' }, as());
    const settings = (await seen())['PUT /fit'].settings;
    const change = { 'PATCH /body/:id': { label: 'x' }, 'PATCH /products/:id': { notes: 'x' }, 'PATCH /saved/:id': { note: 'x' }, 'PATCH /preferences': { usualSize: 'L' }, 'PUT /fit': { settings } };
    const first = await seen();
    for (const name of Object.keys(change) as (keyof typeof change)[]) {
      const target = { ...as(), id: (first[name] as { id?: string }).id };
      const input = { version: first[name]!.version, ...change[name] };
      await app.ok(name, input as never, target);
      const late = await app.call(name, input as never, target);
      expect([late.status, late.error.code], name).toEqual([409, 'conflict']);
      expect(late.error.current, name).toEqual((await seen())[name]);
    }
  });
  test('cannot bring back what was deleted', async () => {
    const g = await app.ok('POST /garments', { name: 'Gone', category: 'tshirt' }, as());
    await app.ok('DELETE /garments/:id', {}, { ...as(), id: g.id });
    expect((await app.call('PATCH /garments/:id', { version: g.version, name: 'Back' }, { ...as(), id: g.id })).status).toBe(404);
    expect((await app.ok('GET /garments', {}, as())).items).toEqual([]);
  });
});

describe('a request that is wrong', () => {
  test('is refused in words, not with details of the server', async () => {
    const r = await app.call('POST /garments', { name: '', category: 'spaceship' } as unknown as Input<'POST /garments'>, as());
    expect([r.status, r.error.code]).toEqual([400, 'invalid']);
    expect((await app.call('POST /garments', {} as Input<'POST /garments'>, { ...as(), raw: '{"name":' })).status).toBe(400);
    for (const id of ['1', "x' or 1=1", randomUUID()]) expect((await app.call('GET /garments/:id', {}, { ...as(), id })).status, id).toBe(404);
  });
  test('that is too large is stopped, also when it lies about its length or is compressed', async () => {
    const big = JSON.stringify({ name: 'x'.repeat(400_000), category: 'tshirt' });
    for (const headers of [{}, { 'content-length': '10' }] as Record<string, string>[]) {
      const r = await app.call('POST /garments', {} as Input<'POST /garments'>, { ...as(), raw: big, headers });
      expect([r.status, r.error.code]).toEqual([413, 'too_large']);
    }
    const bomb = gzipSync(Buffer.alloc(60_000_000, 32));
    const r = await app.call('POST /import', {} as Input<'POST /import'>, { ...as(), raw: new Uint8Array(bomb), headers: { 'content-encoding': 'gzip' } });
    expect(r.status).toBe(413);
  });
  test('is never kept by a browser or a proxy', async () => {
    for (const r of [await app.call('GET /me', {}, as()), await app.call('GET /me', {})]) expect(r.headers.get('cache-control')).toBe('no-store');
  });
  test('without signing in gets nothing, whatever it asks', async () => {
    const { ENDPOINTS } = await import('@/contract/v1');
    for (const [name, e] of Object.entries(ENDPOINTS) as [EndpointName, { public?: boolean }][]) {
      if (e.public) continue;
      const r = await app.call(name, {} as never, { id: randomUUID() });
      expect([r.status, r.error?.code], name).toEqual([401, 'signed_out']);
    }
  });
});

test('outcomes, measurements and settings work through the API too', async () => {
  const p = await app.ok('POST /products', { title: 'Typed', category: 'tshirt', stretch: 'low', hemType: 'straight' }, as());
  const measuredNow = await app.ok('PUT /products/:id/measurements', { rows: rows('M', IDEAL) }, { ...as(), id: p.id });
  expect(measuredNow.measurements).toHaveLength(Object.keys(IDEAL).length);
  const o = await app.ok('POST /outcomes', entry(p.id, { ratings: { chest: 0 } }), as());
  const list = await app.ok('GET /outcomes', {}, as());
  expect(list.items.map((x) => x.id)).toEqual([o.id]);
  expect((await app.ok('POST /outcomes/:id/wardrobe', {}, { ...as(), id: o.id })).name).toContain('Typed');
  const fit = await app.ok('GET /fit', {}, as());
  const changed = await app.ok('PUT /fit', { version: fit.current.version, settings: fit.current.settings, reason: 'Same again' }, as());
  expect(changed.version).toBe(fit.current.version + 1);
  expect((await app.call('PUT /fit', { version: fit.current.version, settings: fit.current.settings }, as())).status).toBe(409);
  expect((await app.ok('POST /fit/undo', {}, as())).settings).toEqual(fit.current.settings);
});

test('a job can be stopped and started again', async () => {
  const job = await app.ok('POST /imports', { url: link() }, as());
  expect(await app.ok('POST /jobs/:id/cancel', {}, { ...as(), id: job.id })).toMatchObject({ status: 'cancelled', code: 'cancelled' });
  expect((await app.ok('GET /jobs', { active: 'true' }, as())).items).toEqual([]);
  app.supabase.state.asked.length = 0;
  expect(await app.ok('POST /jobs/:id/retry', {}, { ...as(), id: job.id })).toMatchObject({ id: job.id, status: 'queued' });
  expect(app.supabase.state.asked).toEqual([job.id]);
  expect((await app.ok('GET /jobs', { active: 'true' }, as())).items.map((j) => j.id)).toEqual([job.id]);
});
test('a page that is open in the browser is read without asking anyone', async () => {
  const html = '<html><head><title>Plain tee</title><script type="application/ld+json">{"@type":"Product","name":"Plain tee","brand":{"name":"Shop"},"offers":{"@type":"Offer","price":"40","priceCurrency":"USD","availability":"https://schema.org/InStock"}}</script></head><body>Plain tee</body></html>';
  const job = await app.ok('POST /imports/page', { url: link(), html, via: 'share' }, as());
  expect(job).toMatchObject({ status: 'done', code: 'ok' });
  expect(app.supabase.state.requests.filter((r) => r.path.includes('/functions/'))).toEqual([]);
  expect((await app.ok('GET /products/:id', {}, { ...as(), id: job.productId! })).title).toBe('Plain tee');
});
test('a price can be read again', async () => {
  const id = await app.product(me);
  const job = await app.ok('POST /products/:id/refresh', {}, { ...as(), id });
  expect(job).toMatchObject({ kind: 'refresh', status: 'queued' });
  await app.read(job.id, { url: job.url!, variants: [{ colour: 'Navy', size: 'M', price: 25, currency: 'USD', availability: 'in_stock', note: '', url: job.url! }] });
  expect(await app.ok('GET /jobs/:id', {}, { ...as(), id: job.id })).toMatchObject({ status: 'done', productId: id });
  expect((await app.ok('GET /products/:id', {}, { ...as(), id })).priceFrom).toBe(25);
});
test('wears, washes and body charts are kept with what they belong to', async () => {
  const g = await app.ok('POST /garments', { name: 'Old tee', category: 'tshirt' }, as());
  await app.ok('POST /garments/:id/wears', { wornOn: '2026-02-01', ratings: { chest: 1 }, overall: 7, movement: '', rideUp: 1, notes: '' }, { ...as(), id: g.id });
  const washed = await app.ok('POST /garments/:id/washes', { washedOn: '2026-02-02', method: 'Cold', notes: '' }, { ...as(), id: g.id });
  expect(washed).toMatchObject({ wears: [{ wornOn: '2026-02-01', overall: 7 }], washes: [{ washedOn: '2026-02-02', method: 'Cold' }], currentFeedback: { chest: 1 } });
  const id = await app.product(me);
  const p = await app.ok('PUT /products/:id/body-ranges', { rows: [{ size: 'M', measure: 'chest', minCm: 96, maxCm: 102, original: '96-102' }] }, { ...as(), id });
  expect(p.sizes).toContain('M');
  expect((await app.call('PUT /products/:id/body-ranges', { rows: [{ size: 'M', measure: 'chest', minCm: 102, maxCm: 96, original: '' }] }, { ...as(), id })).status).toBe(400);
});
test('a suggested range can be accepted, and taken back', async () => {
  await app.ok('POST /import', { mode: 'merge', dryRun: false, file: example }, as());
  for (const title of ['One', 'Two', 'Three']) {
    const p = await app.ok('POST /products', { title, category: 'tshirt', stretch: 'low', hemType: 'straight' }, as());
    await app.ok('PUT /products/:id/measurements', { rows: rows('M', IDEAL) }, { ...as(), id: p.id });
    await app.ok('POST /saved', { productId: p.id, size: 'M' }, as());
    await app.ok('POST /outcomes', entry(p.id, { ratings: { waist: 1 } }), as());
  }
  const fit = await app.ok('GET /fit', {}, as());
  const [s] = fit.suggestions;
  expect(s).toMatchObject({ field: 'waist', fabric: 'low' });
  const after = await app.ok('POST /fit/suggestions/:id', { decision: 'accepted' }, { ...as(), id: s!.id });
  expect(after.current.settings.bands.low!.waist).toEqual(s!.after);
  expect((await app.ok('POST /fit/undo', {}, as())).settings).toEqual(fit.current.settings);
});
