/**
 * Walks the whole path through a running Forma, on the real database, and proves that two people cannot reach each other's data.
 *
 *   npx tsx scripts/check-live-api.mts <secrets file> <site address> [product link]
 *
 * It makes two invented accounts, uses invented measurements, reads one real product page, and removes both accounts at the end.
 * example.com addresses receive no mail: the code is taken from the admin service.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { createClient, ApiError, type CallOptions, type Params } from '../src/contract/client';
import { ENDPOINTS, type EndpointName, type Input, type Output } from '../src/contract/v1';

const [path, origin, given] = process.argv.slice(2);
if (!path || !origin) throw new Error('Name the secrets file and the site address.');
// A page the online service has read before, so a failure here is about Forma and not about a link.
const reads = JSON.parse(readFileSync('src/retailers/cloud-reads.json', 'utf8')) as { store: string; url: string; code: string }[];
const link = given ?? reads.find((r) => r.store === 'everlane' && r.code === 'ok')!.url;
const s = JSON.parse(readFileSync(path, 'utf8')) as { url: string; keys: { service_role: string } };

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok || detail === '' ? '' : `  (${JSON.stringify(detail)?.slice(0, 400)})`}`);
};
const admin = async (method: string, where: string, body?: object) => {
  const r = await fetch(`${s.url}/auth/v1/admin${where}`, { method, headers: { apikey: s.keys.service_role, authorization: `Bearer ${s.keys.service_role}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`The admin service answered ${r.status} to ${method} ${where.split('/')[1]}`);
  return (await r.json().catch(() => ({}))) as { id?: string; email_otp?: string };
};

/** One device: a browser that keeps cookies, or an app that keeps tokens. */
class Device {
  private cookies = new Map<string, string>();
  token: string | null = null;
  constructor(readonly client: 'web' | 'native', private from = new URL(origin!).origin) {}
  /** The same cookies, sent by a page of another website. */
  elsewhere(): Device {
    const d = new Device('web', 'https://elsewhere.example');
    d.cookies = new Map(this.cookies);
    return d;
  }
  private request: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (this.client === 'web') {
      if (this.cookies.size) headers.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
      headers.set('origin', this.from);
    } else if (this.token) headers.set('authorization', `Bearer ${this.token}`);
    const r = await fetch(input, { ...init, headers });
    for (const c of r.headers.getSetCookie()) {
      const [pair] = c.split(';') as [string];
      const at = pair.indexOf('=');
      if (/max-age=0(;|$)/i.test(c)) this.cookies.delete(pair.slice(0, at));
      else this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
      if (!/HttpOnly/i.test(c) || !/Secure/i.test(c) || !/SameSite=(Lax|Strict)/i.test(c)) check('every cookie is closed to scripts and other sites', false, c.replace(/=[^;]*/, '=…'));
    }
    return r;
  };
  private typed = createClient(`${origin}/api/v1`, (...a) => this.request(...a));
  call = <N extends EndpointName>(name: N, input: Input<N>, id?: string, options?: CallOptions): Promise<Output<N>> => this.typed(name, input, { id } as Params<N>, options);
  raw = (where: string, init?: RequestInit) => this.request(`${origin}/api/v1${where}`, init);
  hasCookies = () => this.cookies.size;
}
/** How a call was refused, or the answer when it was not. A call that does not exist also answers 404, so the code is part of it. */
const refusal = (work: Promise<unknown>): Promise<string | { answered: unknown }> => work.then((answered) => ({ answered }), (e: unknown) => (e instanceof ApiError ? `${e.status} ${e.code}` : Promise.reject(e)));

const made: string[] = [];
async function account(name: string): Promise<string> {
  const email = `forma-check-${name}-${randomUUID().slice(0, 8)}@example.com`;
  made.push((await admin('POST', '/users', { email, email_confirm: true })).id!);
  return email;
}
async function signIn(email: string, client: 'web' | 'native'): Promise<Device> {
  const { email_otp: code } = await admin('POST', '/generate_link', { type: 'magiclink', email });
  const device = new Device(client);
  const { me, tokens } = await device.call('POST /auth/verify', { email, code: code!, client });
  if (me.email !== email) check('the right person is signed in', false);
  if (client === 'web') check('the website gets a cookie and no token', tokens === null && device.hasCookies() === 2);
  else device.token = tokens!.accessToken;
  return device;
}
const garment = (name: string, chest: number): Input<'POST /garments'> => ({
  name, brand: 'Invented', category: 'tshirt', labelSize: 'M', overall: 9,
  measurements: Object.fromEntries(Object.entries({ shoulder: 45, chest, waist: 51, hem: 50, frontLength: 70, sleeveLength: 21, sleeveOpening: 18 }).map(([k, v]) => [k, { originalValue: v, originalUnit: 'cm' as const }])),
});
const took = async <T,>(what: string, work: Promise<T>): Promise<T> => {
  const t = performance.now();
  const value = await work;
  console.log(`      ${what}: ${((performance.now() - t) / 1000).toFixed(2)} s`);
  return value;
};

try {
  const stranger = new Device('web');
  check('the site is up and reaches its records', (await stranger.call('GET /health', {})).database);
  const [open, missing]: [string[], string[]] = [[], []];
  for (const name of Object.keys(ENDPOINTS) as EndpointName[]) {
    if ('public' in ENDPOINTS[name] && (ENDPOINTS[name] as { public?: boolean }).public) continue;
    const [method, where] = name.split(' ') as [string, string];
    const r = await stranger.raw(where.replace(':id', randomUUID()), { method, ...(method === 'GET' || method === 'DELETE' ? {} : { body: '{}', headers: { 'content-type': 'application/json' } }) });
    if (r.status !== 401) (r.headers.get('content-type')?.includes('json') ? open : missing).push(`${name} ${r.status}`);
  }
  check('no call that needs signing in answers without it', open.length === 0, open);
  check('every call in the contract exists', missing.length === 0, missing);

  const [emailA, emailB] = [await account('a'), await account('b')];
  check('a wrong code is refused', /^(400|401|422) (signed_out|invalid)$/.test(String(await refusal(new Device('web').call('POST /auth/verify', { email: emailA, code: '000000', client: 'web' })))));
  const a = await signIn(emailA, 'web');
  const b = await signIn(emailB, 'native');

  // The path: garment, link, analysis, save, open again.
  const mine = await took('adding a garment', a.call('POST /garments', garment('Invented tee', 54)));
  const snapshot = await a.call('POST /body', { label: 'Invented', measuredOn: '2026-01-05', notes: '', data: { context: {}, values: { chest: 101 }, pairs: {}, unknown: [] } });
  const key = randomUUID();
  let job = await took('asking for a page', a.call('POST /imports', { url: link }, undefined, { key }));
  check('asking twice with the same key is one job', (await a.call('POST /imports', { url: link }, undefined, { key })).id === job.id);
  const started = performance.now();
  while (!['done', 'failed', 'cancelled'].includes(job.status) && performance.now() - started < 60_000) {
    await new Promise((r) => setTimeout(r, 700));
    job = await a.call('GET /jobs/:id', {}, job.id);
  }
  console.log(`      reading ${new URL(link).hostname}: ${((performance.now() - started) / 1000).toFixed(1)} s, ${job.status} ${job.code}: ${job.message}`);
  if (job.status !== 'done' || !job.productId) throw new Error(`The page did not become a product: ${job.code}`);
  check('the page became a product', true);
  const before = await took('opening the product', a.call('GET /products/:id', {}, job.productId!));
  check('someone new is asked for their ranges, and gets no score', before.analysis.headline === 'Set your trial ranges first.' && before.analysis.sizes.every((z) => z.score === null), before.analysis.headline);
  const fit = await a.call('GET /fit', {});
  const ranges = Object.fromEntries(Object.entries({ shoulder: 45, chest: 54, waist: 52, hem: 51, frontLength: 70, sleeveLength: 21, sleeveOpening: 18, collar: 20 }).map(([k, v]) => [k, { min: v - 2, max: v + 2 }])) as NonNullable<Input<'PUT /fit'>['settings']['bands']['low']>;
  await a.call('PUT /fit', { version: fit.current.version, settings: { ...fit.current.settings, bands: { low: ranges, medium: ranges } } });
  const product = await took('opening it again with ranges', a.call('GET /products/:id', {}, job.productId!));
  const size = product.analysis.closestSize ?? product.sizes[0] ?? 'M';
  console.log(`      ${product.brand} "${product.title}", ${product.currency} ${product.priceFrom}, ${product.sizes.length} sizes, ${product.measurements.length} measurements. Closest: ${product.analysis.closestSize}. "${product.analysis.headline}"`);
  check('it has sizes and a price', product.sizes.length > 0 && product.priceFrom !== null);
  check('it is held against the garment just added', product.analysis.sizes.some((z) => z.fields.length > 0), product.analysis.notes);
  const saved = await took('saving it', a.call('POST /saved', { productId: product.id, size, colour: product.colours[0] ?? '', note: 'Invented note' }));
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(await sharp({ create: { width: 900, height: 1100, channels: 3, background: '#1c2740' } }).withExif({ IFD0: { Make: 'Invented camera' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 52/1 0/1' } }).jpeg().toBuffer())], { type: 'image/jpeg' }), 'tee.jpg');
  form.set('caption', 'Invented');
  const pictured = await took('adding a photo', a.call('POST /garments/:id/photos', {} as never, mine.id, { form }));
  const photo = pictured.photos[0];
  check('the photo opens for its owner', !!photo && (await fetch(photo.url)).ok);
  if (photo) check('and has lost its location and camera', !(await sharp(Buffer.from(await (await fetch(photo.url)).arrayBuffer())).metadata()).exif);

  const again = await signIn(emailA, 'native');
  const list = (await again.call('GET /saved', {})).items;
  check('a second device sees the saved piece', list.length === 1 && list[0]!.id === saved.id && list[0]!.note === 'Invented note', list.length);
  check('with the same verdict', (await again.call('GET /products/:id', {}, product.id)).analysis.headline === product.analysis.headline);
  const newer = await again.call('PATCH /saved/:id', { note: 'Changed on the phone', version: saved.version }, saved.id);
  const clash = await a.call('PATCH /saved/:id', { note: 'Changed on the desk', version: saved.version }, saved.id).then(() => null, (e: unknown) => e as ApiError);
  check('a change made on an old copy is refused and shows the newer one', clash?.status === 409 && (clash.current as { note?: string } | undefined)?.note === newer.note, clash?.status);

  // Everything A has, asked for by B.
  const other = await b.call('POST /garments', garment('Other invented tee', 60));
  const ids = { garments: mine.id, body: snapshot.id, products: product.id, jobs: job.id, saved: saved.id, photos: photo?.id ?? randomUUID() };
  const tries: [string, Promise<unknown>][] = [
    ['GET garment', b.call('GET /garments/:id', {}, ids.garments)], ['PATCH garment', b.call('PATCH /garments/:id', { name: 'taken', version: 1 }, ids.garments)], ['DELETE garment', b.call('DELETE /garments/:id', {}, ids.garments)],
    ['wear', b.call('POST /garments/:id/wears', { wornOn: '2026-02-01', ratings: {}, overall: null, movement: '', rideUp: null, notes: '' }, ids.garments)], ['wash', b.call('POST /garments/:id/washes', { washedOn: '2026-02-01', method: '', notes: '' }, ids.garments)],
    ['PATCH body', b.call('PATCH /body/:id', { label: 'taken', version: 1 }, ids.body)], ['DELETE body', b.call('DELETE /body/:id', {}, ids.body)], ['DELETE photo', b.call('DELETE /photos/:id', {}, ids.photos)],
    ['GET product', b.call('GET /products/:id', {}, ids.products)], ['PATCH product', b.call('PATCH /products/:id', { title: 'taken', version: 1 }, ids.products)], ['DELETE product', b.call('DELETE /products/:id', {}, ids.products)],
    ['measure product', b.call('PUT /products/:id/measurements', { rows: [{ size: 'M', field: 'chest', value: 50, unit: 'cm' }] }, ids.products)], ['refresh product', b.call('POST /products/:id/refresh', {}, ids.products)],
    ['save product', b.call('POST /saved', { productId: ids.products, size: 'M' }, undefined)], ['PATCH saved', b.call('PATCH /saved/:id', { note: 'taken', version: 1 }, ids.saved)], ['DELETE saved', b.call('DELETE /saved/:id', {}, ids.saved)],
    ['GET job', b.call('GET /jobs/:id', {}, ids.jobs)], ['cancel job', b.call('POST /jobs/:id/cancel', {}, ids.jobs)], ['retry job', b.call('POST /jobs/:id/retry', {}, ids.jobs)],
    ['compare', b.call('GET /compare', { a: ids.products, sizeA: 'M', b: ids.products, sizeB: 'L' }, undefined)], ['checkout', b.call('POST /products/:id/checkout', {}, ids.products)],
    ['ask a chat', b.call('POST /ai/handoffs', { provider: 'anthropic', productIds: [ids.products] }, undefined)], ['outcome', b.call('POST /outcomes', { productId: ids.products, size: 'M', decision: 'kept', happenedOn: '2026-02-01', ratings: {}, overall: null, movement: '', rideUp: null, notes: '' }, undefined)],
  ];
  const answers = await Promise.all(tries.map(async ([what, work]) => [what, await refusal(work)] as const));
  const leaks = answers.filter(([, r]) => r !== '404 not_found');
  check(`B is told "not found" for all ${tries.length} ways to A's records`, leaks.length === 0, leaks);
  const lists = { garments: (await b.call('GET /garments', {})).items.map((x) => x.id), products: (await b.call('GET /products', {})).items, saved: (await b.call('GET /saved', {})).items, jobs: (await b.call('GET /jobs', {})).items, body: (await b.call('GET /body', {})).items, searches: (await b.call('GET /searches', {})).items };
  check('B\'s lists hold only B\'s records', lists.garments.length === 1 && lists.garments[0] === other.id && !lists.products.length && !lists.saved.length && !lists.jobs.length && !lists.body.length && !lists.searches.length, lists);
  check('and A still has everything', (await a.call('GET /garments/:id', {}, mine.id)).name === 'Invented tee' && (await a.call('GET /saved', {})).items.length === 1);
  check('the same link read by B is B\'s own copy', await b.call('POST /imports', { url: link }).then((j) => j.id !== job.id && j.productId !== product.id));

  const forged = [await refusal(a.elsewhere().call('POST /garments', garment('forged', 50))), await refusal(a.elsewhere().call('DELETE /garments/:id', {}, mine.id)), await refusal(a.elsewhere().call('POST /auth/signout', { everywhere: true }))];
  check('a change sent from another website is refused, even with A\'s cookies', forged.every((r) => r === '403 forbidden'), forged);
  check('and changes nothing', (await a.call('GET /garments', {})).items.length === 1);

  await a.call('POST /auth/signout', { everywhere: true });
  check('signing out removes the cookies', a.hasCookies() === 0);
  check('signing out everywhere ends the other device at once', (await refusal(again.call('GET /garments', {}))) === '401 signed_out');
  check('and leaves B alone', (await b.call('GET /me', {})).email === emailB);
} catch (error) {
  check('the test ran to its end', false, error instanceof Error ? `${error.message} ${error.stack?.split('\n')[1]?.trim()}` : error);
} finally {
  for (const id of made) await admin('DELETE', `/users/${id}`).catch((e: Error) => check(`the invented account ${id} was removed`, false, e.message));
}
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
