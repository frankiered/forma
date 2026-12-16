/**
 * Walks the whole path through a running Forma, on the real database, and proves that two people cannot reach each other's data.
 *
 *   npx tsx scripts/check-live-api.mts <secrets file> <site address> [product link]
 *
 * It makes two invented accounts, uses invented measurements, reads one real product page, and removes both accounts at the end.
 * example.com addresses receive no mail: the code is taken from the admin service.
 */
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { ApiError } from '../src/contract/client';
import { ENDPOINTS, type EndpointName, type Input } from '../src/contract/v1';
import { Device, account, check, knownPage, leftovers, made, refusal, rest, signIn, withCleanUp } from './live/support';

const link = rest[0] ?? knownPage();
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

await withCleanUp(async () => {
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

  // A store that refuses tools: nobody asks it, and the page the person has open is read instead. The page here is invented.
  const closed = 'https://www.mrporter.com/en-us/mens/product/invented/clothing/t-shirts/invented-tee/0000000000000001';
  const sent = await a.call('POST /imports', { url: closed });
  check('a store that refuses tools is answered at once with "open the page"', sent.status === 'failed' && sent.code === 'needs_page', [sent.status, sent.code, sent.message]);
  const html = `<html><head><title>Invented tee</title><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: 'Invented tee', brand: { '@type': 'Brand', name: 'Invented' }, material: '100% cotton', offers: { '@type': 'Offer', price: '95.00', priceCurrency: 'USD', availability: 'https://schema.org/InStock' } })}</script></head><body><h1>Invented tee</h1><p>100% cotton. An invented page for a test.</p></body></html>`;
  const shared = await a.call('POST /imports/page', { url: closed, html, via: 'share' });
  const opened = shared.productId ? await a.call('GET /products/:id', {}, shared.productId) : null;
  check('the open page becomes a product', opened?.title === 'Invented tee' && opened.priceFrom === 95, [shared.status, shared.code, shared.message]);

  const began = performance.now();
  let found = await took('asking for a search', a.call('POST /search', { text: 'white cotton crew neck t-shirt', filters: { stores: ['everlane', 'buckmason', 'vuori'] } }));
  while (!['done', 'failed', 'cancelled'].includes(found.job.status) && performance.now() - began < 90_000) {
    await new Promise((r) => setTimeout(r, 1500));
    found = await a.call('GET /search/:id', {}, found.job.id);
  }
  console.log(`      searching: ${((performance.now() - began) / 1000).toFixed(1)} s, ${found.job.status}, ${found.saved.length} saved, ${found.live.length} live, ${found.unverified.length} not checked. ${found.messages.join(' ')}`);
  for (const h of found.live.slice(0, 4)) console.log(`        ${h.store?.name}: ${h.title}, ${h.currency} ${h.priceFrom}, ${h.match}${h.notConfirmed.length ? `, not confirmed: ${h.notConfirmed.join(', ')}` : ''}`);
  check('a search ends, and finds the piece already read', found.job.status === 'done' && found.saved.some((h) => h.productId === product.id), found.job);
  check('B cannot open A\'s search', (await refusal(b.call('GET /search/:id', {}, found.job.id))) === '404 not_found');

  const file = await took('exporting everything', a.call('GET /export', {}));
  const trial = await b.call('POST /import', { mode: 'merge', dryRun: true, file });
  check('a trial restore changes nothing', trial.dryRun && (await b.call('GET /garments', {})).items.length === 1, trial.counts);
  const restored = await took('restoring it into B', b.call('POST /import', { mode: 'merge', dryRun: false, file }));
  const copy = (await b.call('GET /garments', {})).items.find((g) => g.name === 'Invented tee');
  check('the restore brings the garment and its photo', restored.problems.length === 0 && !!copy?.photos[0]?.url && (await fetch(copy.photos[0].url)).ok, restored);
  const twice = await b.call('POST /import', { mode: 'merge', dryRun: false, file });
  check('restoring again adds nothing', Object.values(twice.counts).every((c) => c.added === 0), twice.counts);

  check('an account is not deleted by a half-hearted request', /^400/.test(String(await refusal(b.call('DELETE /account', { confirm: 'yes' } as never)))));
  await took('deleting B\'s account', b.call('DELETE /account', { confirm: 'delete everything' }));
  check('B\'s session ended with it', (await refusal(b.call('GET /me', {}))) === '401 signed_out');
  const left = await leftovers(made[1]!);
  check('nothing of B is left: no row, no photo, no login', left.rows === 0 && left.files === 0 && left.users === 0, left);
  check('and A still has the photo', (await fetch((await a.call('GET /garments/:id', {}, mine.id)).photos[0]!.url)).ok);

  await a.call('POST /auth/signout', { everywhere: true });
  check('signing out removes the cookies', a.hasCookies() === 0);
  check('signing out everywhere ends the other device at once', (await refusal(again.call('GET /garments', {}))) === '401 signed_out');
});
