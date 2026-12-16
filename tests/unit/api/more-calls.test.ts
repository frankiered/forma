import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Input, Output } from '@/contract/v1';
import { NO_RANGES } from '@/engine/evaluate';
import { STORE_MANIFESTS } from '@/retailers';
import example from '../../../seed/example-seed.json';
import { IDEAL, entry, measured, page, rows } from '../services/support/things';
import type { SignedIn } from './support/supabase';
import { openApp, type App } from './support/app';

let app: App;
let me: SignedIn;
vi.spyOn(console, 'error').mockImplementation(() => undefined);
beforeAll(async () => { app = await openApp(); }, 60_000);
afterAll(() => app.close());
let n = 0;
beforeEach(async () => {
  me = await app.supabase.signIn(`more-${++n}@example.test`);
  app.supabase.state.down.clear();
  app.supabase.state.requests.length = 0;
});
const as = () => ({ as: me });
const numbers = (values: Record<string, number>, size = 'M') => Object.entries(values).map(([f, cm]) => measured(f, cm, size));
async function picture(caption = 'Front'): Promise<FormData> {
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(await sharp({ create: { width: 60, height: 80, channels: 3, background: '#445566' } }).png().toBuffer())], { type: 'image/png' }), 'x.png');
  form.set('caption', caption);
  return form;
}
const garment = async (name = 'Old tee') => app.ok('POST /garments', { name, category: 'tshirt' }, as());
const addPhoto = async (id: string) => app.ok('POST /garments/:id/photos', {}, { ...as(), id, form: await picture() });

describe('photos', () => {
  test('are kept privately, opened for five minutes, and removed with their garment', async () => {
    const g = await garment();
    const withPhoto = await addPhoto(g.id);
    const [photo] = withPhoto.photos;
    expect(photo).toMatchObject({ caption: 'Front' });
    expect(photo!.url).toContain(`/object/sign/photos/${me.userId}/${photo!.id}.jpg`);
    expect(Math.round((Date.parse(photo!.expiresAt) - Date.now()) / 60_000)).toBe(5);
    expect([...app.supabase.state.files.keys()].filter((k) => k.startsWith(me.userId))).toEqual([`${me.userId}/${photo!.id}.jpg`]);
    await app.ok('DELETE /garments/:id', {}, { ...as(), id: g.id });
    expect([...app.supabase.state.files.keys()].filter((k) => k.startsWith(me.userId))).toEqual([]);
  });
  test('can be removed one at a time', async () => {
    const g = await garment();
    const first = (await addPhoto(g.id)).photos[0]!;
    await addPhoto(g.id);
    await app.ok('DELETE /photos/:id', {}, { ...as(), id: first.id });
    const left = (await app.ok('GET /garments/:id', {}, { ...as(), id: g.id })).photos;
    expect(left).toHaveLength(1);
    expect([...app.supabase.state.files.keys()].filter((k) => k.startsWith(me.userId))).toEqual([`${me.userId}/${left[0]!.id}.jpg`]);
  });
  test('that are something else are refused, and the wardrobe opens even when pictures cannot', async () => {
    const g = await garment();
    const form = new FormData();
    form.set('file', new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), 'x.png');
    expect((await app.call('POST /garments/:id/photos', {}, { ...as(), id: g.id, form })).status).toBe(400);
    expect((await app.call('POST /garments/:id/photos', {}, { ...as(), id: g.id, form: new FormData() })).status).toBe(400);
    await addPhoto(g.id);
    app.supabase.state.down.add('/storage');
    expect((await app.ok('GET /garments', {}, as())).items[0]!.photos).toMatchObject([{ url: '' }]);
  });
  test('sent twice with one key are kept once', async () => {
    const g = await garment();
    const key = randomUUID();
    for (let i = 0; i < 2; i++) await app.ok('POST /garments/:id/photos', {}, { ...as(), id: g.id, form: await picture(), key });
    expect((await app.ok('GET /garments/:id', {}, { ...as(), id: g.id })).photos).toHaveLength(1);
  });
});

describe('a pasted size chart', () => {
  test('is read and labeled, and nothing is saved', async () => {
    const r = await app.ok('POST /charts/read', { text: 'Size\tPit to pit (cm)\tShoulder (cm)\nM\t51\t43\nL\t53\t45', options: { kind: 'garment_flat' } }, as());
    expect(r.measurements).toContainEqual(expect.objectContaining({ size: 'M', field: 'chest', label: 'Chest', cm: 51, originalUnit: 'cm' }));
    expect(r.measurements).toHaveLength(4);
    expect((await app.ok('GET /products', {}, as())).items).toEqual([]);
  });
  test('asks when it cannot know', async () => {
    expect((await app.ok('POST /charts/read', { text: 'Size\tChest\nM\t51' }, as())).questions).toEqual(['unit']);
    expect((await app.ok('POST /charts/read', { text: 'Size\tChest\nM\t102', options: { unit: 'cm' } }, as())).questions).toEqual(['kind']);
  });
});

test('stores are listed with what they allow, and the counts add up', async () => {
  const r = await app.ok('GET /stores', {}, as());
  expect(r.items).toHaveLength(STORE_MANIFESTS.length);
  expect(Object.values(r.totals).reduce((a, b) => a + b, 0)).toBe(STORE_MANIFESTS.length);
});

describe('two pieces side by side', () => {
  const good = { composition: '100% cotton', measurements: numbers(IDEAL) };
  const seeded = () => app.ok('POST /import', { mode: 'merge', dryRun: false, file: example }, as());
  test('says what is missing while you have no ranges', async () => {
    const r = await compare(await app.product(me, good), await app.product(me, good));
    expect([r.better, r.why]).toEqual(['unclear', NO_RANGES]);
  });
  const compare = (a: string, b: string, more = {}) => app.ok('GET /compare', { a, sizeA: 'M', b, sizeB: 'M', ...more }, as());
  test('names the better one, and why', async () => {
    await seeded();
    const a = await app.product(me, good);
    const b = await app.product(me, { measurements: numbers({ ...IDEAL, chest: 44, shoulder: 38 }) });
    const r = await compare(a, b);
    expect(r.better).toBe('a');
    expect(r.why.length).toBeGreaterThan(20);
    expect((await compare(b, a)).better).toBe('b');
    expect(r.rows.find((x) => x.field === 'chest')).toMatchObject({ label: 'Chest', aCm: 51, bCm: 44, differenceCm: 7, comparable: true });
  });
  test('says when they are as good as each other, and when nobody can know', async () => {
    await seeded();
    const [a, b] = [await app.product(me, good), await app.product(me, good)];
    expect((await compare(a, b)).better).toBe('neither');
    const little = await app.product(me, { measurements: [] });
    expect((await compare(a, little)).better).toBe('unclear');
    const jacket = await app.product(me, { ...good, category: 'jacket' });
    expect((await compare(a, jacket)).better).toBe('unclear');
  });
  test('gives no difference for numbers taken between different points', async () => {
    const other = await app.product(me, { measurements: numbers(IDEAL).map((m) => (m.field === 'sleeveLength' ? { ...m, landmark: 'different' as const } : m)) });
    const r = await compare(await app.product(me, good), other);
    expect(r.rows.find((x) => x.field === 'sleeveLength')).toMatchObject({ differenceCm: null, comparable: false });
  });
  test('holds both against the tee you pick', async () => {
    const own = await app.ok('POST /garments', { name: 'Mine', category: 'tshirt', measurements: { chest: { originalValue: 50, originalUnit: 'cm' } } }, as());
    const r = await compare(await app.product(me, good), await app.product(me, good), { tee: own.id });
    expect(r.owned).toMatchObject({ garmentId: own.id });
    expect(r.rows.find((x) => x.field === 'chest')!.ownedCm).toBe(50);
  });
  test('refuses a size that is not sold', async () => {
    const a = await app.product(me, good);
    expect((await app.call('GET /compare', { a, sizeA: 'XXL', b: a, sizeB: 'M' }, as())).status).toBe(400);
  });
});

describe('the way to the shop', () => {
  const at = (colour: string, size: string, url: string, price = 40) => ({ colour, size, price, currency: 'USD', availability: 'in_stock' as const, note: '', url });
  const go = (id: string, colour = '', size = '') => app.ok('POST /products/:id/checkout', { colour, size }, { ...as(), id });
  test('opens the exact color and size only when the shop gives that its own address', async () => {
    const url = 'https://shop.example/exact';
    const id = await app.product(me, { url, variants: [at('White', 'M', `${url}?v=1`), at('White', 'L', `${url}?v=2`), at('Navy', 'M', `${url}?v=3`, 45)] });
    expect(await go(id, 'Navy', 'M')).toMatchObject({ url: `${url}?v=3`, selects: 'color_and_size', colour: 'Navy', size: 'M', price: 45, availability: 'in_stock', stale: false });
    expect(await go(id)).toMatchObject({ url, selects: 'nothing' });
    expect(await go(id, 'White')).toMatchObject({ url, selects: 'nothing' });
    expect(await go(id, 'Green', 'M')).toMatchObject({ url, selects: 'nothing', price: null, availability: 'unknown' });
  });
  test('says when only the color is chosen there', async () => {
    const url = 'https://shop.example/color';
    const id = await app.product(me, { url, variants: [at('White', 'M', `${url}/white`), at('White', 'L', `${url}/white`), at('Navy', 'M', `${url}/navy`)] });
    const r = await go(id, 'White', 'L');
    expect(r).toMatchObject({ url: `${url}/white`, selects: 'color' });
    expect(r.message).toContain('size L');
  });
  test('never leaves the shop the piece came from', async () => {
    const url = 'https://shop.example/safe';
    const id = await app.product(me, { url, variants: [at('White', 'M', 'https://evil.example/pay'), at('White', 'L', 'https://shop.example.evil.example/pay')] });
    for (const size of ['M', 'L']) expect(await go(id, 'White', size)).toMatchObject({ url, selects: 'nothing' });
  });
  test('says when there is no shop page, and when the price is old', async () => {
    const typed = await app.ok('POST /products', { title: 'Typed' }, as());
    expect((await app.call('POST /products/:id/checkout', {}, { ...as(), id: typed.id })).status).toBe(400);
    const old = await app.product(me, { fetchedAt: '2026-01-02T00:00:00.000Z' });
    expect((await go(old)).stale).toBe(true);
  });
});

describe('the same garment at two shops', () => {
  const tee = (over = {}) => ({ brand: 'Nowhere', styleCode: 'NW-1234', variants: [{ colour: 'Navy', size: 'M', price: 40, currency: 'USD', availability: 'in_stock' as const, note: '', url: '' }], ...over });
  const chest = async (id: string) => (await app.ok('GET /products/:id', {}, { ...as(), id })).measurements.filter((m) => m.field === 'chest');
  test('shares its measurements in both directions, with where they came from', async () => {
    const first = 'https://one.example/tee';
    const without = await app.product(me, tee({ measurements: [] }));
    const withNumbers = await app.product(me, tee({ url: first, measurements: [measured('chest', 52)] }));
    expect(await chest(without)).toMatchObject([{ cm: 52, origin: 'import', sourceUrl: first, inUse: true }]);
    const third = await app.product(me, tee({ measurements: [] }));
    expect(await chest(third)).toMatchObject([{ cm: 52, sourceUrl: first }]);
    const p = await app.ok('GET /products/:id', {}, { ...as(), id: third });
    expect(p.importNotes.join(' ')).toContain('one.example');
    expect(withNumbers).not.toBe(third);
  });
  test('shows a disagreement and copies nothing', async () => {
    await app.product(me, tee({ measurements: [measured('chest', 52)] }));
    const b = await app.product(me, tee({ measurements: [measured('chest', 55)] }));
    expect(await chest(b)).toHaveLength(1);
    expect((await app.ok('GET /products/:id', {}, { ...as(), id: b })).importNotes.join(' ')).toMatch(/55 cm.*52 cm|52 cm.*55 cm/);
  });
  test('follows a correction at the first shop, and shows a used piece without counting it', async () => {
    const url = 'https://two.example/tee';
    const copy = await app.product(me, tee({ measurements: [] }));
    await app.product(me, tee({ url, measurements: [measured('chest', 52)] }));
    await app.database.admin.query("update app.jobs set updated_at = now() - interval '1 day', created_at = now() - interval '1 day' where owner_id = $1", [me.userId]);
    const again = await app.ok('POST /imports', { url, fresh: true }, as());
    await app.read(again.id, tee({ url, measurements: [measured('chest', 53)] }));
    await app.ok('GET /products', {}, as());
    expect(await chest(copy)).toMatchObject([{ cm: 53, sourceUrl: url }]);

    const used = await app.product(me, tee({ condition: 'used', measurements: [] }));
    expect(await chest(used)).toEqual([]);
    expect((await app.ok('GET /products/:id', {}, { ...as(), id: used })).importNotes.join(' ')).toContain('53 cm');
  });
  test('never mixes two garments that only look alike', async () => {
    await app.product(me, tee({ styleCode: '', measurements: [measured('chest', 52)] }));
    expect(await chest(await app.product(me, tee({ styleCode: '', measurements: [] })))).toEqual([]);
  });
});

describe('a chat assistant', () => {
  const source = 'https://brand.example/tee';
  const answer = (url: string, over = {}) => JSON.stringify({ format: 'forma-research', version: 1, claims: [{ productUrl: url, field: 'chest', size: 'M', value: 54, unit: 'cm', currency: null, sourceUrl: source, quote: 'Chest M 54 cm' }], suggestions: [], summary: 'Found it.', ...over });
  async function asked(): Promise<{ id: string; url: string; handoff: Output<'POST /ai/handoffs'> }> {
    const url = `https://shop.example/asked-${randomUUID()}`;
    const id = await app.product(me, { url, measurements: [], composition: '' });
    return { id, url, handoff: await app.ok('POST /ai/handoffs', { provider: 'anthropic', productIds: [id], question: 'What is the chest width?' }, as()) };
  }
  test('is offered by hand, and automatic use is off', async () => {
    const { items } = await app.ok('GET /ai', {}, as());
    expect(items.map((p) => [p.name, p.automatic.available])).toEqual([['Claude', false], ['ChatGPT', false]]);
  });
  test('gets a request without a single number of yours', async () => {
    await app.ok('POST /body', { label: 'Me', measuredOn: null, notes: 'Private note', data: { context: { heightCm: 181.5 }, values: { chest: 101.5 }, pairs: {}, unknown: [] } }, as());
    const { handoff, url } = await asked();
    expect(handoff.prompt).toContain(url);
    expect(handoff.prompt).not.toMatch(/181\.5|101\.5|Private note|example\.test/);
    expect(handoff.leftOut.length).toBeGreaterThan(0);
  });
  test('is checked first. What you accept is kept apart until you pick it', async () => {
    const { id, url, handoff } = await asked();
    expect((await app.call('POST /ai/handoffs/:id/accept', { keys: ['x'] }, { ...as(), id: handoff.id })).status).toBe(400);
    const preview = await app.ok('POST /ai/handoffs/:id/answer', { text: answer(url) }, { ...as(), id: handoff.id });
    expect(preview).toMatchObject({ handoffId: handoff.id, kind: 'json', items: [{ productId: id, status: 'can_add' }] });
    const look = () => app.ok('GET /products/:id', {}, { ...as(), id });
    expect((await look()).measurements).toEqual([]);

    const keys = preview.items.map((i) => i.key);
    const before = (await look()).analysis;
    expect(await app.ok('POST /ai/handoffs/:id/accept', { keys }, { ...as(), id: handoff.id })).toEqual({ added: 1 });
    expect(await app.ok('POST /ai/handoffs/:id/accept', { keys }, { ...as(), id: handoff.id })).toEqual({ added: 0 });
    const p = await look();
    expect(p.measurements).toMatchObject([{ field: 'chest', cm: 54, origin: 'ai', landmark: 'unknown', reliability: 'manual', chosen: false, inUse: false, sourceUrl: source }]);
    expect(p.analysis).toEqual(before);

    const picked = await app.ok('PATCH /products/:id', { version: p.version, chooseMeasurementId: p.measurements[0]!.id }, { ...as(), id });
    expect(picked.measurements).toMatchObject([{ chosen: true, inUse: true }]);
  });
  test('cannot be made to say more than was pasted', async () => {
    const { url, handoff } = await asked();
    await app.ok('POST /ai/handoffs/:id/answer', { text: answer(url, { claims: [] }) }, { ...as(), id: handoff.id });
    expect(await app.ok('POST /ai/handoffs/:id/accept', { keys: ['claim-0', 'claim-1', '0', '1'], items: [{ field: 'chest', cm: 99 }] } as Input<'POST /ai/handoffs/:id/accept'>, { ...as(), id: handoff.id })).toEqual({ added: 0 });
  });
  test('adds a fact in words as evidence, not as a price or a correction', async () => {
    const { id, url, handoff } = await asked();
    const text = answer(url, { claims: [{ productUrl: url, field: 'composition', size: null, value: '100% cotton', unit: null, currency: null, sourceUrl: source, quote: 'Made of 100% cotton' }] });
    const preview = await app.ok('POST /ai/handoffs/:id/answer', { text }, { ...as(), id: handoff.id });
    await app.ok('POST /ai/handoffs/:id/accept', { keys: preview.items.map((i) => i.key) }, { ...as(), id: handoff.id });
    const p = await app.ok('GET /products/:id', {}, { ...as(), id });
    expect(p.evidence).toContainEqual(expect.objectContaining({ field: 'composition', value: '100% cotton', sourceUrl: source, editedByYou: false }));
    expect(p.composition).toBe('');
  });
});

describe('a search', () => {
  test('answers with saved pieces at once and with live ones later, and can be forgotten', async () => {
    const saved = await app.product(me, { title: 'Heavy navy tee', measurements: numbers(IDEAL) });
    const now = await app.ok('POST /search', { text: 'navy cotton tee' }, as());
    expect(now.saved.map((h) => h.productId)).toEqual([saved]);
    expect(now.live).toEqual([]);
    const hit = page({ url: 'https://other.example/tee', title: 'Navy cotton tee', fetchedAt: new Date().toISOString(), measurements: numbers(IDEAL) });
    if (now.job.status !== 'done') await app.finishJob(now.job.id, { products: [hit], unverified: [{ url: 'https://maybe.example/x', title: 'Perhaps', reason: 'Could not be opened' }], messages: ['One shop was slow.'] });
    const later = await app.ok('GET /search/:id', {}, { ...as(), id: now.job.id });
    expect(later.live).toMatchObject([{ url: 'https://other.example/tee', productId: null }]);
    expect(later.unverified).toMatchObject([{ title: 'Perhaps' }]);
    expect((await app.ok('GET /searches', {}, as())).items.map((s) => s.text)).toEqual(['navy cotton tee']);
    await app.ok('DELETE /searches', {}, as());
    expect((await app.ok('GET /searches', {}, as())).items).toEqual([]);
  });
});

describe('everything in one file', () => {
  async function fill(): Promise<void> {
    const g = await garment();
    await addPhoto(g.id);
    const id = await app.product(me, { measurements: numbers(IDEAL) });
    await app.ok('POST /saved', { productId: id, size: 'M', colour: 'Navy' }, as());
    await app.ok('POST /outcomes', entry(id), as());
  }
  const tables = (file: unknown) => (file as { tables: Record<string, object[]> }).tables;
  test('comes out, and goes back in to an empty account the same', async () => {
    await fill();
    const r = await app.call('GET /export', {}, as());
    expect(r.headers.get('content-disposition')).toMatch(/^attachment; filename="forma-export-\d{4}-\d\d-\d\d\.json"$/);
    const file = r.body;
    expect(JSON.stringify(file)).not.toContain(me.userId);

    me = await app.supabase.signIn(`empty-${n}@example.test`);
    const trial = await app.ok('POST /import', { mode: 'merge', dryRun: true, file }, as());
    expect(trial).toMatchObject({ dryRun: true, counts: { garments: { found: 1, added: 1 }, outcomes: { added: 1 } } });
    expect((await app.ok('GET /garments', {}, as())).items).toEqual([]);
    expect([...app.supabase.state.files.keys()].some((k) => k.startsWith(me.userId))).toBe(false);
    const done = await app.ok('POST /import', { mode: 'merge', dryRun: false, file }, as());
    expect(done.counts).toEqual(trial.counts);
    const again = await app.ok('GET /export', {}, as());
    for (const name of ['garments', 'products', 'saved_items', 'outcomes', 'predictions', 'photos']) expect(tables(again)[name], name).toEqual(tables(file)[name]);
    expect((again as unknown as { photos: unknown }).photos).toEqual((file as unknown as { photos: unknown }).photos);
  });
  test('can be sent compressed', async () => {
    await fill();
    const file = await app.ok('GET /export', {}, as());
    const raw = new Uint8Array(gzipSync(JSON.stringify({ mode: 'merge', dryRun: true, file })));
    expect((await app.call('POST /import', {} as Input<'POST /import'>, { ...as(), raw, headers: { 'content-encoding': 'gzip' } })).status).toBe(200);
  });
  test('leaves nothing behind when it cannot be read, not even a picture', async () => {
    await fill();
    const file = (await app.ok('GET /export', {}, as())) as unknown as { tables: Record<string, Record<string, unknown>[]> };
    me = await app.supabase.signIn(`broken-${n}@example.test`);
    file.tables.outcomes![0]!.decision = 'burned';
    const r = await app.call('POST /import', { mode: 'merge', dryRun: false, file }, as());
    expect([r.status, r.error.code]).toEqual([400, 'invalid']);
    expect((await app.ok('GET /garments', {}, as())).items).toEqual([]);
    expect([...app.supabase.state.files.keys()].some((k) => k.startsWith(me.userId))).toBe(false);
  });
});

describe('deleting the account', () => {
  const confirm = { confirm: 'delete everything' as const };
  const left = async (who: SignedIn) => {
    const tables = await app.database.admin.query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE'");
    const out: string[] = [];
    for (const { name } of tables) if ((await app.database.admin.query(`select 1 from app.${name} where owner_id = $1 limit 1`, [who.userId])).length) out.push(name);
    if ((await app.database.admin.query('select 1 from auth.users where id = $1', [who.userId])).length) out.push('auth.users');
    if ((await app.database.admin.query('select 1 from auth.sessions where user_id = $1', [who.userId])).length) out.push('auth.sessions');
    if ((await app.database.admin.query("select 1 from storage.objects where name like $1 || '/%'", [who.userId])).length) out.push('storage.objects');
    if ([...app.supabase.state.files.keys()].some((k) => k.startsWith(who.userId))) out.push('files');
    return out;
  };
  async function fill(): Promise<void> {
    const g = await garment();
    await addPhoto(g.id);
    const id = await app.product(me, { measurements: numbers(IDEAL) });
    await app.ok('PUT /products/:id/measurements', { rows: rows('L', IDEAL) }, { ...as(), id });
    await app.ok('POST /saved', { productId: id, size: 'M' }, { ...as(), key: randomUUID() });
    await app.ok('POST /outcomes', entry(id), as());
    await app.ok('POST /search', { text: 'navy tee' }, as());
    await app.ok('POST /ai/handoffs', { provider: 'openai', productIds: [id] }, as());
    await app.ok('DELETE /garments/:id', {}, { ...as(), id: (await garment('Short lived')).id });
  }
  test('needs the exact words', async () => {
    expect((await app.call('DELETE /account', {} as typeof confirm, as())).status).toBe(400);
    expect(await left(me)).toContain('auth.users');
  });
  test('removes every row, photo and session, and nobody else’s', async () => {
    await fill();
    const other = me;
    const before = await left(other);
    me = await app.supabase.signIn(`leaving-${n}@example.test`);
    await fill();
    // A picture that no record mentions goes too.
    await app.database.admin.query("insert into storage.objects (bucket_id, name) values ('photos', $1)", [`${me.userId}/${randomUUID()}.jpg`]);
    app.supabase.state.requests.length = 0;
    const r = await app.call('DELETE /account', confirm, { ...as(), by: 'cookie' });
    expect([r.status, r.body]).toEqual([200, { ok: true }]);
    expect(r.cookies.every((c) => c.includes('Max-Age=0'))).toBe(true);
    expect(await left(me)).toEqual([]);
    expect(await left(other)).toEqual(before);
    expect((await app.call('GET /me', {}, as())).status).toBe(401);
    const order = app.supabase.state.requests.map((x) => x.path);
    expect(order.findIndex((p) => p.includes('/admin/users/'))).toBeGreaterThan(order.findIndex((p) => p.includes('/object/list/photos')));
    expect(order.filter((p) => p.includes('/admin/'))).toHaveLength(1);
  });
  test('changes nothing while the pictures cannot be removed', async () => {
    await fill();
    const before = await left(me);
    app.supabase.state.down.add('/storage');
    expect((await app.call('DELETE /account', confirm, as())).status).toBe(503);
    expect(await left(me)).toEqual(before);
  });
  test('that stopped halfway can be run again', async () => {
    await fill();
    app.supabase.state.down.add('/auth/v1/admin');
    const r = await app.call('DELETE /account', confirm, { ...as(), by: 'cookie' });
    expect([r.status, r.cookies]).toEqual([503, []]);
    expect(await left(me)).toEqual(['auth.users', 'auth.sessions']);
    app.supabase.state.down.clear();
    expect((await app.call('DELETE /account', confirm, { ...as(), by: 'cookie' })).status).toBe(200);
    expect(await left(me)).toEqual([]);
  });
});
