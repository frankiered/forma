import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiError, createClient, type CallOptions, type Params } from '@/contract/client';
import { ENDPOINTS, errorBody, type EndpointName, type Input, type Output } from '@/contract/v1';
import { STORE_MANIFESTS } from '@/retailers';
import { startStub, type Stub } from '../../e2e/stub-api.mjs';

let stub: Stub;
let cookie = '';
const seen = new Set<EndpointName>();
const withCookie: typeof fetch = async (url, init) => {
  const r = await fetch(url, { ...init, headers: { ...(init?.headers as Record<string, string>), cookie } });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0]!;
  return r;
};
const raw = () => createClient(`${stub.url}/api/v1`, withCookie);
/** Every answer must satisfy the contract exactly as a client would read it. */
async function call<N extends EndpointName>(name: N, input: Input<N>, params?: Params<N>, options?: CallOptions): Promise<Output<N>> {
  seen.add(name);
  const answer = await raw()(name, input, (params ?? {}) as Params<N>, options);
  const read = ENDPOINTS[name].output.safeParse(answer);
  expect(read.success ? '' : `${name}: ${read.error.message}`).toBe('');
  return answer;
}
const refused = async (work: Promise<unknown>): Promise<ApiError> => {
  const error = await work.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};
const signIn = async (email: string) => {
  await call('POST /auth/code', { email });
  return call('POST /auth/verify', { email, code: '123456', client: 'web' });
};
const settle = async (id: string) => {
  for (let i = 0; i < 80; i++) {
    const job = await call('GET /jobs/:id', {}, { id });
    if (!['queued', 'running', 'waiting'].includes(job.status)) return job;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('The job never ended');
};

beforeAll(async () => {
  stub = await startStub({ port: 0, speed: 20 });
});
afterAll(() => stub.close());

describe('the stand-in API answers as the contract says', () => {
  it('signs in with six digits and refuses everything before that', async () => {
    cookie = '';
    expect((await refused(call('GET /me', {}))).code).toBe('signed_out');
    expect((await refused(call('POST /auth/verify', { email: 'one@example.com', code: '000000', client: 'web' }))).code).toBe('invalid');
    expect((await signIn('one@example.com')).tokens).toBeNull();
    expect((await call('GET /me', {})).email).toBe('one@example.com');
    expect((await call('POST /auth/verify', { email: 'one@example.com', code: '123456', client: 'native' })).tokens).not.toBeNull();
    await call('POST /auth/refresh', { refreshToken: 'stub' });
    await call('GET /health', {});
    await call('GET /realtime', {});
  });

  it('can be as untidy as real shops, and still keeps to the contract', async () => {
    await signIn('untidy@example.com');
    const { items } = await call('GET /products', {});
    const whole = await Promise.all(items.slice(0, 3).map((p) => call('GET /products/:id', {}, { id: p.id })));
    const [everything, bare, broken] = whole;
    expect([everything!.images.length, everything!.colours.length, everything!.sizes.length, everything!.importNotes.length, everything!.brand]).toEqual([9, 24, 14, 40, '']);
    expect(everything!.title.length).toBeGreaterThanOrEqual(110);
    expect([bare!.images, bare!.measurements, bare!.priceFrom]).toEqual([[], [], null]);
    expect([broken!.currency, broken!.priceFrom! > 1000]).toEqual(['JPY', true]);
    expect((await call('GET /saved', {})).items.length).toBeGreaterThan(5);
    await call('GET /garments', {});
    // Someone new has nothing to be judged against yet.
    await signIn('empty@example.com');
    const typed = await call('POST /products', { title: 'Plain crew tee', category: 'tshirt' } as Input<'POST /products'>);
    expect([typed.analysis.headline, typed.analysis.calibrated, (await call('GET /fit', {})).current.settings.bands.low]).toEqual(['Set your trial ranges first.', false, null]);
    cookie = '';
    await signIn('one@example.com');
  });

  it('answers preferences, body and wardrobe, with versions', async () => {
    const p = await call('GET /preferences', {});
    expect((await call('PATCH /preferences', { unit: 'in', version: p.version })).unit).toBe('in');
    const stale = await refused(call('PATCH /preferences', { unit: 'cm', version: p.version }));
    expect([stale.status, stale.code]).toEqual([409, 'conflict']);
    expect(errorBody.shape.error.shape.current).toBeDefined();
    expect(stale.current).toMatchObject({ unit: 'in' });

    const body = (await call('GET /body', {})).items[0]!;
    const added = await call('POST /body', { label: 'After summer', measuredOn: '2026-06-01', notes: '', data: body.data });
    await call('PATCH /body/:id', { notes: 'Morning', version: added.version }, { id: added.id });
    await call('DELETE /body/:id', {}, { id: added.id });

    const g = await call('POST /garments', { name: 'Invented tee', category: 'tshirt', measurements: { chest: { originalValue: 20, originalUnit: 'in' } } });
    expect(g.measurements[0]!.cm).toBeCloseTo(50.8);
    expect((await call('GET /garments', {})).items.length).toBeGreaterThan(3);
    const changed = await call('PATCH /garments/:id', { notes: 'Soft', version: g.version }, { id: g.id });
    expect(changed.version).toBe(g.version + 1);
    await call('POST /garments/:id/wears', { wornOn: '2026-06-02', ratings: { chest: 1 }, overall: 7, movement: '', rideUp: 0, notes: '' }, { id: g.id });
    await call('POST /garments/:id/washes', { washedOn: '2026-06-03', method: 'Cold', notes: '' }, { id: g.id });
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), 'a.jpg');
    form.set('caption', 'Front');
    const photo = await call('POST /garments/:id/photos', {}, { id: g.id }, { form });
    expect(photo.photos[0]!.caption).toBe('Front');
    await call('DELETE /photos/:id', {}, { id: photo.photos[0]!.id });
    expect((await call('GET /garments/:id', {}, { id: g.id })).photos).toHaveLength(0);
    await call('DELETE /garments/:id', {}, { id: g.id });
  });

  it('moves an import through its stages, once per link', async () => {
    const url = 'https://bottega-prova.example/pima-tee';
    const job = await call('POST /imports', { url });
    expect(job.status).toBe('queued');
    expect((await call('POST /imports', { url: `${url}?utm_source=x` })).id).toBe(job.id);
    await call('GET /jobs', { active: 'true' });
    const done = await settle(job.id);
    expect(done.code).toBe('ok');
    expect((await call('GET /products/:id', {}, { id: done.productId! })).title).toContain('pima');
    const closed = await settle((await call('POST /imports', { url: 'https://officina-chiusa.example/boxy-tee' })).id);
    expect(closed.code).toBe('needs_page');
    const read = await settle((await call('POST /imports/page', { url: 'https://officina-chiusa.example/boxy-tee', html: `<html>${'x'.repeat(60)}</html>`, via: 'bookmarklet' })).id);
    expect(read.code).toBe('ok');
    const slow = await call('POST /imports', { url: 'https://bottega-prova.example/slow-tee' });
    expect((await call('POST /jobs/:id/cancel', {}, { id: slow.id })).status).toBe('cancelled');
    expect((await call('POST /jobs/:id/retry', {}, { id: slow.id })).status).toBe('queued');
  });

  it('shows, corrects and checks out a product', async () => {
    const { items } = await call('GET /products', {});
    expect(new Set(items.map((i) => i.verdict))).toEqual(new Set(['strong', 'try_first', 'skip']));
    const p = await call('GET /products/:id', {}, { id: items[0]!.id });
    const size = p.sizes[1]!;
    const typed = await call('PUT /products/:id/measurements', { rows: [{ size, field: 'chest', value: 53, unit: 'cm' }] }, { id: p.id });
    expect(typed.measurements.find((m) => m.size === size && m.field === 'chest' && m.inUse)?.cm).toBe(53);
    await call('PUT /products/:id/measurements', { rows: [{ size, field: 'chest', value: null, unit: 'cm' }] }, { id: p.id });
    await call('PUT /products/:id/body-ranges', { rows: [{ size, measure: 'chest', minCm: 96, maxCm: 101, original: '38-40 in' }] }, { id: p.id });
    const now = await call('GET /products/:id', { tee: p.analysis.owned!.garmentId }, { id: p.id });
    await call('PATCH /products/:id', { notes: 'Seen in the window', version: now.version }, { id: p.id });
    expect((await refused(call('PATCH /products/:id', { notes: 'Late', version: now.version }, { id: p.id }))).code).toBe('conflict');
    expect((await settle((await call('POST /products/:id/refresh', {}, { id: p.id })).id)).kind).toBe('refresh');
    const out = await call('POST /products/:id/checkout', { size, colour: p.colours[0] }, { id: p.id });
    expect(out.url).toMatch(/^http/);
    expect(items.some((i) => i.stale)).toBe(true);
    const typedIn = await call('POST /products', { title: 'Typed tee' });
    expect(typedIn.analysis.verdict).toBe('insufficient');
    await call('DELETE /products/:id', {}, { id: typedIn.id });
    const chart = await call('POST /charts/read', { text: 'Size\tS\tM\nChest\t50\t52', options: {} });
    expect(chart.questions).toContain('unit');
    const read = await call('POST /charts/read', { text: 'Size\tS\tM\nChest\t50\t52', options: { unit: 'cm' } });
    expect(read.measurements).toHaveLength(2);
  });

  it('streams a search, and lists stores and saved pieces', async () => {
    const first = await call('POST /search', { text: 'navy tee', filters: {} });
    expect(first.live).toHaveLength(0);
    await settle(first.job.id);
    const last = await call('GET /search/:id', {}, { id: first.job.id });
    expect(new Set(last.live.map((h) => h.match))).toEqual(new Set(['confirmed', 'possible']));
    expect(last.unverified.length).toBeGreaterThan(0);
    const many = await call('POST /search', { text: 'every pair of trousers', filters: {} });
    const cheap = await call('GET /search/:id', { sort: 'price_up', condition: 'used', limit: '10' }, { id: many.job.id });
    expect(cheap.live).toHaveLength(10);
    expect(cheap.live.every((h) => h.condition === 'used')).toBe(true);
    expect([cheap.total < cheap.found, cheap.facets.conditions.map((c) => c.value).sort()]).toEqual([true, ['new', 'used']]);
    expect((await call('GET /searches', {})).items.map((x) => x.text)).toContain('navy tee');
    await call('DELETE /searches', {});
    expect((await call('GET /stores', {})).items).toHaveLength(STORE_MANIFESTS.length);

    const saved = (await call('GET /saved', {})).items;
    const p = (await call('GET /products', {})).items[0]!;
    const key = crypto.randomUUID();
    const one = await call('POST /saved', { productId: p.id, size: 'L', colour: 'Navy' }, undefined, { key });
    expect((await call('POST /saved', { productId: p.id, size: 'L', colour: 'Navy' }, undefined, { key })).id).toBe(one.id);
    await call('PATCH /saved/:id', { note: 'For May', version: one.version }, { id: one.id });
    expect((await refused(call('PATCH /saved/:id', { note: 'Late', version: one.version }, { id: one.id }))).current).toMatchObject({ note: 'For May' });
    await call('DELETE /saved/:id', {}, { id: one.id });
    expect((await call('GET /saved', {})).items).toHaveLength(saved.length);
    const [a, b] = saved;
    const c = await call('GET /compare', { a: a!.product.id, sizeA: a!.size, b: b!.product.id, sizeB: b!.size });
    expect(c.rows.length).toBeGreaterThan(5);
  });

  it('keeps outcomes, settings, assistants and the whole account', async () => {
    const { items } = await call('GET /products', {});
    const o = await call('POST /outcomes', { productId: items[0]!.id, size: 'M', decision: 'kept', happenedOn: '2026-06-02', ratings: { chest: 0 }, overall: 8, movement: '', rideUp: 0, notes: '' });
    await call('GET /outcomes', {});
    await call('POST /outcomes/:id/wardrobe', {}, { id: o.id });
    await call('DELETE /outcomes/:id', {}, { id: o.id });

    const fit = await call('GET /fit', {});
    const put = await call('PUT /fit', { settings: { ...fit.current.settings, strongScore: 88 }, reason: 'Test', version: fit.current.version });
    expect(put.version).toBe(fit.current.version + 1);
    expect((await call('POST /fit/undo', {})).settings.strongScore).toBe(fit.current.settings.strongScore);
    await call('POST /fit/suggestions/:id', { decision: 'accepted' }, { id: fit.suggestions[0]!.id });

    expect((await call('GET /ai', {})).items.map((p) => p.automatic.available)).toEqual([false, false]);
    const h = await call('POST /ai/handoffs', { provider: 'anthropic', productIds: [items[0]!.id] });
    const good = await call('POST /ai/handoffs/:id/answer', { text: stub.goodAnswer }, { id: h.id });
    expect(good.items.map((i) => i.status).sort()).toEqual(['can_add', 'rejected', 'unverified']);
    expect((await call('POST /ai/handoffs/:id/answer', { text: '{"format":"forma-research","claims":[' }, { id: h.id })).kind).toBe('text');
    expect((await call('POST /ai/handoffs/:id/accept', { keys: [good.items[0]!.key] }, { id: h.id })).added).toBe(1);

    const file = await call('GET /export', {});
    expect((await call('POST /import', { mode: 'merge', dryRun: true, file })).dryRun).toBe(true);
    await call('POST /auth/signout', { everywhere: false });
    expect((await refused(call('GET /saved', {}))).status).toBe(401);
    await signIn('one@example.com');
    await call('DELETE /account', { confirm: 'delete everything' });
    expect((await refused(call('GET /me', {}))).status).toBe(401);
  });

  it('gives a new person an empty account', async () => {
    await signIn('empty-one@example.com');
    expect((await call('GET /me', {})).empty).toBe(true);
    expect((await call('GET /saved', {})).items).toHaveLength(0);
  });

  it('covers every call in the contract', () => {
    expect(Object.keys(ENDPOINTS).filter((name) => !seen.has(name as EndpointName))).toEqual([]);
  });
});
