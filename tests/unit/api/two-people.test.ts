import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { ENDPOINTS, type EndpointName, type Input } from '@/contract/v1';
import { IDEAL, entry, measured, rows } from '../services/support/things';
import { SUPABASE, type SignedIn } from './support/supabase';
import { openApp, type App } from './support/app';

/** Written into everything that Anna owns, so it can be looked for in every answer that Ben gets. */
const MARK = 'ANNAS-OWN';
let app: App;
let anna: SignedIn;
let ben: SignedIn;
vi.spyOn(console, 'error').mockImplementation(() => undefined);

type WithId = Extract<EndpointName, `${string}:id${string}`>;
const hers = {} as Record<'body' | 'garment' | 'photo' | 'job' | 'product' | 'other' | 'measurement' | 'search' | 'saved' | 'outcome' | 'handoff' | 'key', string>;
let before: string;
let names: string[];

/** Every row and file of one person, as the database itself sees them. */
async function everythingOf(who: SignedIn): Promise<string> {
  const tables = await app.database.admin.query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE' order by 1");
  const out: Record<string, unknown> = {};
  for (const { name } of tables) out[name] = (await app.database.admin.query(`select to_jsonb(t) as row from app.${name} t where owner_id = $1 order by seq`, [who.userId])).map((r) => r.row);
  out.files = [...app.supabase.state.files].filter(([k]) => k.startsWith(who.userId)).map(([k, v]) => [k, app.supabase.hash(v)]);
  out.objects = await app.database.admin.query("select name from storage.objects where name like $1 || '/%' order by 1", [who.userId]);
  return JSON.stringify(out);
}
const photo = async (): Promise<FormData> => {
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(await sharp({ create: { width: 40, height: 40, channels: 3, background: '#334455' } }).jpeg().toBuffer())], { type: 'image/jpeg' }), 'x.jpg');
  form.set('caption', MARK);
  return form;
};

beforeAll(async () => {
  app = await openApp();
  [anna, ben] = [await app.supabase.signIn('anna@example.test'), await app.supabase.signIn('ben@example.test')];
  const as = { as: anna };
  hers.body = (await app.ok('POST /body', { label: MARK, measuredOn: null, notes: MARK, data: { context: {}, values: { chest: 101.5 }, pairs: {}, unknown: [] } }, as)).id;
  hers.garment = (await app.ok('POST /garments', { name: MARK, category: 'tshirt', measurements: { chest: { originalValue: 51, originalUnit: 'cm' } } }, as)).id;
  hers.photo = (await app.ok('POST /garments/:id/photos', {}, { ...as, id: hers.garment, form: await photo() })).photos[0]!.id;
  await app.ok('POST /garments/:id/wears', { wornOn: '2026-01-02', ratings: {}, overall: 8, movement: MARK, rideUp: null, notes: MARK }, { ...as, id: hers.garment });
  hers.product = await app.product(anna, { url: 'https://shop.example/annas-own', title: MARK, measurements: Object.entries(IDEAL).map(([f, cm]) => measured(f, cm)) });
  hers.other = await app.product(anna, { url: 'https://shop.example/annas-own-2', title: MARK });
  hers.measurement = (await app.ok('GET /products/:id', {}, { ...as, id: hers.product })).measurements[0]!.id;
  hers.key = randomUUID();
  hers.saved = (await app.ok('POST /saved', { productId: hers.product, size: 'M', note: MARK }, { ...as, key: hers.key })).id;
  hers.outcome = (await app.ok('POST /outcomes', entry(hers.product, { notes: MARK }), as)).id;
  hers.search = (await app.ok('POST /search', { text: `${MARK} navy tee` }, as)).job.id;
  hers.handoff = (await app.ok('POST /ai/handoffs', { provider: 'anthropic', productIds: [hers.product], question: MARK }, as)).id;
  await app.ok('POST /ai/handoffs/:id/answer', { text: MARK }, { ...as, id: hers.handoff });
  hers.job = (await app.ok('POST /imports', { url: 'https://shop.example/annas-open-job' }, as)).id;
  const version = (await app.ok('GET /preferences', {}, as)).version;
  await app.ok('PATCH /preferences', { version, styleGoal: MARK }, as);
  before = await everythingOf(anna);
  names = [...Object.entries(hers).filter(([k]) => k !== 'key').map(([, v]) => v), MARK, anna.email, anna.userId, 'annas-own'];
}, 120_000);
afterAll(() => app.close());
const unchanged = async () => expect(await everythingOf(anna)).toBe(before);

/** Every call that names one record. The type makes this list complete: a new call in the contract does not compile without one here. */
const ATTACKS: { [N in WithId]: [who: () => string, input: () => Input<N>] } = {
  'PATCH /body/:id': [() => hers.body, () => ({ version: 1, label: 'Mine now' })], 'DELETE /body/:id': [() => hers.body, () => ({})],
  'GET /garments/:id': [() => hers.garment, () => ({})], 'PATCH /garments/:id': [() => hers.garment, () => ({ version: 1, name: 'Mine now' })], 'DELETE /garments/:id': [() => hers.garment, () => ({})],
  'POST /garments/:id/wears': [() => hers.garment, () => ({ wornOn: '2026-01-03', ratings: {}, overall: null, movement: '', rideUp: null, notes: '' })],
  'POST /garments/:id/washes': [() => hers.garment, () => ({ washedOn: '2026-01-03', method: '', notes: '' })], 'POST /garments/:id/photos': [() => hers.garment, () => ({})], 'DELETE /photos/:id': [() => hers.photo, () => ({})],
  'GET /jobs/:id': [() => hers.job, () => ({})], 'POST /jobs/:id/cancel': [() => hers.job, () => ({})], 'POST /jobs/:id/retry': [() => hers.job, () => ({})],
  'GET /products/:id': [() => hers.product, () => ({})], 'PATCH /products/:id': [() => hers.product, () => ({ version: 1, title: 'Mine now', chooseMeasurementId: hers.measurement })], 'DELETE /products/:id': [() => hers.product, () => ({})],
  'PUT /products/:id/measurements': [() => hers.product, () => ({ rows: rows('M', { chest: 60 }) })], 'PUT /products/:id/body-ranges': [() => hers.product, () => ({ rows: [{ size: 'M', measure: 'chest', minCm: 90, maxCm: 95, original: '' }] })],
  'POST /products/:id/refresh': [() => hers.product, () => ({})], 'POST /products/:id/checkout': [() => hers.product, () => ({})],
  'GET /search/:id': [() => hers.search, () => ({})], 'PATCH /saved/:id': [() => hers.saved, () => ({ version: 1, note: 'Mine now' })], 'DELETE /saved/:id': [() => hers.saved, () => ({})],
  'DELETE /outcomes/:id': [() => hers.outcome, () => ({})], 'POST /outcomes/:id/wardrobe': [() => hers.outcome, () => ({})],
  // A suggestion is named by what it suggests, not by a record. Ben is told that he has no such suggestion.
  'POST /fit/suggestions/:id': [() => 'tshirt:low:chest', () => ({ decision: 'accepted' })],
  'POST /ai/handoffs/:id/answer': [() => hers.handoff, () => ({ text: 'hello' })], 'POST /ai/handoffs/:id/accept': [() => hers.handoff, () => ({ keys: ['claim-1'] })],
};

describe('a second person', () => {
  test.each(Object.keys(ATTACKS) as WithId[])('gets nothing from %s', async (name) => {
    const [id, input] = ATTACKS[name] as [() => string, () => never];
    const own = id();
    const there = await app.call(name, input(), { as: ben, id: own, ...(name === 'POST /garments/:id/photos' ? { form: await photo() } : {}) });
    const nowhere = await app.call(name, input(), { as: ben, id: name === 'POST /fit/suggestions/:id' ? 'tshirt:low:hem' : randomUUID(), ...(name === 'POST /garments/:id/photos' ? { form: await photo() } : {}) });
    expect(there.status).toBe(404);
    // Not even a hint that it exists: the same words as for something that does not.
    expect(there.body).toEqual(nowhere.body);
    await unchanged();
  });

  test('cannot name her records inside his own', async () => {
    const mine = await app.ok('POST /products', { title: 'Ben’s tee' }, { as: ben });
    const tries: [EndpointName, object, string?][] = [
      ['POST /saved', { productId: hers.product, size: 'M' }], ['POST /outcomes', entry(hers.product)],
      ['POST /ai/handoffs', { provider: 'openai', productIds: [hers.product] }], ['POST /ai/handoffs', { provider: 'openai', productIds: [mine.id, hers.product] }],
      ['GET /compare', { a: hers.product, sizeA: 'M', b: hers.other, sizeB: 'M' }], ['PATCH /products/:id', { version: mine.version, chooseMeasurementId: hers.measurement }, mine.id],
    ];
    for (const [name, input, id] of tries) {
      const r = await app.call(name, input as never, { as: ben, id });
      expect(r.status, name).toBe(404);
      for (const word of names) expect(JSON.stringify(r.body), name).not.toContain(word);
    }
    // Her tee as the one to compare with is simply not found among his.
    const p = await app.ok('GET /products/:id', { tee: hers.garment }, { as: ben, id: mine.id });
    expect(p.analysis.owned).toBeNull();
    await unchanged();
  });

  test('sees nothing of hers in any list, count or file', async () => {
    const lists = (Object.keys(ENDPOINTS) as EndpointName[]).filter((name) => name.startsWith('GET ') && !name.includes(':id') && name !== 'GET /compare');
    expect(lists.length).toBeGreaterThan(14);
    for (const name of lists) {
      const r = await app.call(name, {} as never, { as: ben });
      expect(r.status, name).toBe(200);
      for (const word of names) expect(JSON.stringify(r.body), `${name} and ${word}`).not.toContain(word);
    }
    expect((await app.ok('GET /garments', {}, { as: ben })).items).toEqual([]);
    expect((await app.ok('GET /jobs', {}, { as: ben })).items).toEqual([]);
    expect((await app.ok('GET /outcomes', {}, { as: ben })).report.unseen).toBe(0);
    expect((await app.ok('GET /me', {}, { as: ben })).id).toBe(ben.userId);
    expect((await app.ok('GET /realtime', {}, { as: ben })).topic).toBe(`owner:${ben.userId}`);
  });

  test('gets his own job, product and search for the same link and words', async () => {
    const job = await app.ok('POST /imports', { url: 'https://shop.example/annas-open-job' }, { as: ben });
    expect(job.id).not.toBe(hers.job);
    const search = await app.ok('POST /search', { text: `${MARK} navy tee` }, { as: ben });
    expect(search.job.id).not.toBe(hers.search);
    expect(search.saved.map((h) => h.productId)).not.toContain(hers.product);
    await unchanged();
  });

  test('never gets her answer for the same key', async () => {
    const r = await app.call('POST /saved', { productId: hers.product, size: 'M', note: MARK }, { as: ben, key: hers.key });
    expect(r.status).toBe(404);
    expect(JSON.stringify(r.body)).not.toContain(hers.saved);
    await unchanged();
  });

  test('cannot open, sign, add or remove her pictures at the storage service itself', async () => {
    const path = `${anna.userId}/${hers.photo}.jpg`;
    const ask = (where: string, method: string, body?: BodyInit) => app.supabase.request(`${SUPABASE}/storage/v1${where}`, { method, body, headers: { authorization: `Bearer ${ben.accessToken}` } });
    expect(await (await ask('/object/sign/photos', 'POST', JSON.stringify({ expiresIn: 300, paths: [path] }))).json()).toMatchObject([{ signedURL: null }]);
    expect((await ask(`/object/authenticated/photos/${path}`, 'GET')).status).toBe(400);
    expect((await ask(`/object/photos/${anna.userId}/${randomUUID()}.jpg`, 'POST', new Uint8Array([1]))).status).toBe(400);
    expect(await (await ask('/object/list/photos', 'POST', JSON.stringify({ prefix: anna.userId, limit: 100 }))).json()).toEqual([]);
    expect(await (await ask('/object/photos', 'DELETE', JSON.stringify({ prefixes: [path] }))).json()).toEqual([]);
    await unchanged();
  });

  test('can restore her file into his own account, and hers stays as it is', async () => {
    const file = (await app.ok('GET /export', {}, { as: anna })) as unknown as { tables: Record<string, Record<string, unknown>[]> };
    const claimed = structuredClone(file);
    claimed.tables.garments![0]!.owner_id = anna.userId;
    expect((await app.call('POST /import', { mode: 'merge', dryRun: false, file: claimed }, { as: ben })).status).toBe(400);
    await app.ok('POST /import', { mode: 'replace', dryRun: false, file }, { as: ben });
    expect((await app.ok('GET /garments', {}, { as: ben })).items).toHaveLength(1);
    await unchanged();
  });

  test('forgets, signs out everywhere and deletes his account without touching hers', async () => {
    await app.ok('DELETE /searches', {}, { as: ben });
    await app.ok('DELETE /garments/:id', {}, { as: ben, id: hers.garment });
    await unchanged();
    await app.ok('POST /auth/signout', { everywhere: true }, { as: ben });
    expect((await app.call('GET /me', {}, { as: anna })).status).toBe(200);
    ben = await app.supabase.signIn('ben@example.test');
    await app.ok('DELETE /account', { confirm: 'delete everything' }, { as: ben });
    await unchanged();
    expect((await app.call('GET /garments', {}, { as: anna })).body.items).toHaveLength(1);
  });
});
