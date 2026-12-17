import type { z } from 'zod';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import example from '../../../seed/example-seed.json';
import { searchFilters, type SearchState } from '@/contract/v1';
import type { Db } from '@/server/db/db';
import type { ParsedProduct } from '@/server/import/types';
import { finishJobs, jobsToAsk, tidy } from '@/server/services/jobs';
import { listProducts, removeProduct, saveImported } from '@/server/services/products';
import { forgetSearches, getSearch, listSearches, startSearch } from '@/server/services/search';
import { importSeed } from '@/server/services/seed';
import { getPreferences, updatePreferences } from '@/server/services/settings';
import { openTestDatabase, type Person, type TestDatabase } from './support/database';
import { IDEAL, measured, page } from './support/things';

let database: TestDatabase;
let me: Person;
beforeAll(async () => { database = await openTestDatabase(); }, 60_000);
afterAll(() => database.close());
beforeEach(async () => {
  me = await database.person();
  await me.run((db) => importSeed(db, example));
});

const search = (text: string, filters: z.input<typeof searchFilters> = {}) => me.run((db) => startSearch(db, text, searchFilters.parse(filters)));
const look = (id: string) => me.run(async (db) => {
  await finishJobs(db);
  return getSearch(db, id);
});
const prefer = (change: object) => me.run(async (db) => updatePreferences(db, { version: (await getPreferences(db)).version, ...change }));
const job = async (id: string) => (await database.admin.query<{ payload: unknown; result: unknown; status: string }>('select payload, result, status from app.jobs where id = $1', [id]))[0];
const full = Object.entries(IDEAL).map(([f, cm]) => measured(f, cm));
const found = (title: string, over: Partial<ParsedProduct> = {}): ParsedProduct => page({ url: `https://shop.example/${title.toLowerCase().replace(/\W+/g, '-')}`, title, fetchedAt: new Date().toISOString(), ...over });
const reader = <T>(text: string, params: unknown[]) => database.as('service_role', null, async (db: Db) => (await db.query<{ r: T }>(`select ${text} as r`, params))[0]!.r);
const claim = async (id: string) => (await reader<{ lease: string }>("public.claim_job($1, 'edge')", [id])).lease;
const answer = async (s: SearchState, products: ParsedProduct[], more = {}) => reader('public.complete_job($1, $2, $3::jsonb)', [s.job.id, await claim(s.job.id), JSON.stringify({ products, unverified: [], messages: [], ...more })]);

describe('what is saved already', () => {
  test('is searched at once, with unknown facts named, and the job is queued for the rest', async () => {
    const id = await me.run((db) => saveImported(db, found('Saved navy tee', { measurements: full })));
    await me.run((db) => saveImported(db, found('Saved white tee', { variants: [{ ...page().variants[0]!, colour: 'White' }] })));
    const s = await search('navy cotton tee under $80');
    expect(s.saved).toMatchObject([{ productId: id, match: 'confirmed', closestSize: 'M' }]);
    expect(s.saved[0]!.verdict).not.toBe('insufficient');
    expect(s).toMatchObject({ job: { kind: 'search', status: 'queued' }, live: [], understood: { colour: 'navy', maxPrice: '80' } });
    expect(await me.run(jobsToAsk)).toEqual([s.job.id]);
  });
  test('is all there is while offline mode is on', async () => {
    await me.run((db) => saveImported(db, found('Saved navy tee')));
    await prefer({ offline: true });
    const s = await search('navy tee');
    expect(s.saved).toHaveLength(1);
    expect(s.job).toMatchObject({ status: 'done' });
    expect(s.job.message).toMatch(/offline/i);
    expect(await me.run(jobsToAsk)).toEqual([]);
  });
});

describe('what the page reader is told', () => {
  test('is nothing about your body, your size, your wardrobe or your account', async () => {
    const s = await search('navy tee for my 96 cm chest and 79 cm waist, size M, under $80, write to someone@example.test');
    const sent = JSON.stringify((await job(s.job.id))!.payload);
    // Not even the words: the lists of the garment are read whole.
    expect(JSON.parse(sent)).toEqual({ garment: 'tshirt', lists: expect.any(Array), pages: [] });
    expect(sent).not.toMatch(/navy/);
    const garments = (example as { garments: { name: string; brand: string }[] }).garments.flatMap((g) => [g.name, g.brand]);
    for (const word of ['96', '79', 'chest', 'waist', '"M"', 'someone@', me.claims.userId, me.claims.email, ...garments]) expect(sent, word).not.toContain(word);
    // The same goes for the words that are kept.
    const kept = (await me.run(listSearches))[0]!.text;
    for (const word of ['96', '79', 'someone@']) expect(kept, word).not.toContain(word);
  });
});

describe('what was found', () => {
  test('is never called finished before it has been taken in, or the screen would stop looking too early', async () => {
    const s = await search('navy cotton tee under $80');
    await answer(s, [found('Good tee', { measurements: full })]);
    // The reader finished between the taking in and the look, so nothing has been taken in yet.
    const early = await me.run((db) => getSearch(db, s.job.id));
    expect([early.job.status, early.live.map((h) => h.title)]).toEqual(['running', ['Good tee']]);
    const r = await look(s.job.id);
    expect([r.job.status, r.live.map((h) => h.title)]).toEqual(['done', ['Good tee']]);
  });
  test('is scored against your own ranges, and confirmed matches come first', async () => {
    const s = await search('navy cotton tee under $80');
    await answer(s, [found('Unpriced tee', { variants: [{ ...page().variants[1]!, price: null }] }), found('Good tee', { measurements: full }), found('Wool tee', { composition: '100% wool' })], { messages: ['One shop was slow.'] });
    const r = await look(s.job.id);
    expect(r.live.map((h) => [h.title, h.match, h.notConfirmed])).toEqual([['Good tee', 'confirmed', []], ['Unpriced tee', 'possible', ['price']]]);
    expect(r.live[0]).toMatchObject({ closestSize: 'M', productId: null, store: { id: 'generic', name: 'shop.example' } });
    expect(r.live[0]!.verdict).not.toBe('insufficient');
    expect(r.messages).toContain('One shop was slow.');
    expect(r.job.status).toBe('done');
  });
  test('puts a brand you like first when nothing else tells two apart', async () => {
    await prefer({ brands: ['Liked'] });
    const s = await search('navy tee');
    await answer(s, [found('One tee', { brand: 'Other' }), found('Two tee', { brand: 'Liked' })]);
    expect((await look(s.job.id)).live.map((h) => h.brand)).toEqual(['Liked', 'Other']);
  });
  test('shows while the search still runs, and is kept once it is done', async () => {
    const s = await search('navy tee');
    const lease = await claim(s.job.id);
    const part = (products: ParsedProduct[]) => JSON.stringify({ products, unverified: [], messages: [] });
    await reader('public.progress_job($1, $2, $3::jsonb, $4, 60)', [s.job.id, lease, part([found('First tee')]), 'Looking at two more shops']);
    const during = await look(s.job.id);
    expect(during).toMatchObject({ job: { status: 'running', message: 'Looking at two more shops' }, live: [{ title: 'First tee' }] });
    await reader('public.complete_job($1, $2, $3::jsonb)', [s.job.id, lease, part([found('First tee'), found('Second tee')])]);
    expect((await look(s.job.id)).live).toHaveLength(2);
    // The raw pages are gone, and after a month so is the job. The answer stays.
    expect((await job(s.job.id))!.result).toBeNull();
    await database.admin.query('alter table app.jobs disable trigger a_touch');
    await database.admin.query("update app.jobs set updated_at = now() - interval '40 days' where id = $1", [s.job.id]);
    await database.admin.query('alter table app.jobs enable trigger a_touch');
    await me.run(tidy);
    expect(await job(s.job.id)).toBeUndefined();
    expect(await look(s.job.id)).toMatchObject({ job: { status: 'done' }, live: [{ title: 'First tee' }, { title: 'Second tee' }] });
  });
  test('links to the piece once you keep it, and no longer when you delete it', async () => {
    const s = await search('navy tee');
    await answer(s, [found('Good tee')]);
    await look(s.job.id);
    const id = await me.run((db) => saveImported(db, found('Good tee')));
    expect(await look(s.job.id)).toMatchObject({ saved: [{ title: 'Good tee', productId: id }], live: [] });
    await me.run((db) => removeProduct(db, id));
    expect(await look(s.job.id)).toMatchObject({ saved: [], live: [{ title: 'Good tee', productId: null }] });
  });
  test('that makes no sense ends the search and keeps what was saved', async () => {
    await me.run((db) => saveImported(db, found('Saved navy tee')));
    const s = await search('navy tee');
    await reader('public.complete_job($1, $2, $3::jsonb)', [s.job.id, await claim(s.job.id), '{"products":"none"}']);
    expect(await look(s.job.id)).toMatchObject({ job: { status: 'failed' }, live: [], saved: [{ title: 'Saved navy tee' }] });
  });
  test('may hold links nobody could check. They are named, never counted', async () => {
    const s = await search('navy tee');
    await answer(s, [], { unverified: [{ url: 'https://www.zara.com/us/en/a-p1.html', title: 'Zara tee', reason: 'Not opened' }, { url: 'javascript:alert(1)', title: 'bad', reason: '' }] });
    const r = await look(s.job.id);
    expect(r.live).toEqual([]);
    expect(r.unverified).toEqual([{ url: 'https://www.zara.com/us/en/a-p1.html', title: 'Zara tee', reason: 'Not opened', store: { id: 'zara', name: 'Zara' } }]);
  });
});

test('a pasted link is imported, not searched', async () => {
  const s = await search('https://shop.example/some-tee');
  expect(s.job).toMatchObject({ kind: 'import', url: 'https://shop.example/some-tee' });
  expect(await me.run(listSearches)).toEqual([]);
  expect((await look(s.job.id)).job.id).toBe(s.job.id);
});
test('the same request while one is open is the same search, however long its words are', async () => {
  const words = `navy tee ${'heavy loopwheel '.repeat(110)}`;
  const first = await search(words);
  expect((await search(words)).job.id).toBe(first.job.id);
  expect((await search('white tee')).job.id).not.toBe(first.job.id);
});
test('forgetting removes the words, the answers and the work, and no product', async () => {
  const s = await search('navy tee');
  await me.run((db) => saveImported(db, found('Saved navy tee')));
  await me.run(forgetSearches);
  expect(await me.run(listSearches)).toEqual([]);
  expect(await job(s.job.id)).toBeUndefined();
  await expect(look(s.job.id)).rejects.toMatchObject({ code: 'not_found' });
  expect(await me.run(listProducts)).toHaveLength(1);
});
