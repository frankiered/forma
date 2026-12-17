import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece } from '@/retailers/contract';
import type { Db } from '@/server/db/db';
import { toRow } from '@/server/search/catalog';
import { createBody } from '@/server/services/body';
import { finishJobs, jobsToAsk } from '@/server/services/jobs';
import { getSearch, startSearch } from '@/server/services/search';
import { importSeed } from '@/server/services/seed';
import { getPreferences, updatePreferences } from '@/server/services/settings';
import { searchFilters } from '@/contract/v1';
import example from '../../../seed/example-seed.json';
import { openTestDatabase, type Person, type TestDatabase } from './support/database';
import { IDEAL, measured, page } from './support/things';

let database: TestDatabase;
let me: Person;
beforeAll(async () => { database = await openTestDatabase(); }, 60_000);
afterAll(() => database.close());
beforeEach(async () => {
  me = await database.person();
  await database.admin.query('delete from shops.pieces');
  await database.admin.query('delete from shops.lists');
});

const reader = <T>(text: string, params: unknown[]) => database.as('service_role', null, async (db: Db) => (await db.query<{ r: T }>(`select ${text} as r`, params))[0]!.r);
const piece = (title: string, over: Partial<ListedPiece> = {}): ListedPiece => ({
  url: `https://www.jamesperse.com/products/${title.toLowerCase().replace(/\W+/g, '-')}`, title, brand: 'James Perse', category: 'trousers', imageUrl: 'https://cdn.example/a.jpg', currency: 'USD', text: '',
  variants: ['30', '32'].map((size) => ({ colour: 'Navy', size, price: 120, availability: 'in_stock' })), ...over,
});
const colour = (name: string, price = 120): Partial<ListedPiece> => ({ variants: [{ colour: name, size: '32', price, availability: 'in_stock' }] });
const keep = (store: string, garment: CategoryId, pieces: ListedPiece[] | null, message = '') => reader<number>('public.save_list($1, $2, $3::jsonb, $4)', [store, garment, pieces && JSON.stringify(pieces.map((p, i) => toRow(p, i))), message]);
/** Every store that can be searched for this garment was read just now. */
const allFresh = (garment: CategoryId) => database.admin.query("insert into shops.lists (store, garment, pieces, read_at) select s, $1, 1, now() from unnest($2::text[]) s on conflict (store, garment) do update set read_at = now()", [garment, STORES]);
const STORES = ['jamesperse', 'buckmason', 'alo', 'apc', 'bananarepublic', 'boggi', 'clubmonaco', 'cuts', 'endclothing', 'everlane', 'jcrew', 'lucafaloni', 'nn07', 'orlebarbrown', 'piniparma', 'ragandbone', 'shopbop', 'ssense', 'sunspel', 'theoutnet', 'tomford', 'trueclassic', 'uniqlo', 'vince', 'vuori', 'zegna'];
const search = (text: string) => me.run((db) => startSearch(db, text, searchFilters.parse({})));
const titles = (s: { live: { title: string }[] }) => s.live.map((h) => h.title);

describe('the shared shelf', () => {
  test('is read by people who are signed in, and written by the page reader only', async () => {
    await keep('jamesperse', 'trousers', [piece('Field Pant')]);
    expect(await me.run((db) => db.query('select url from shops.pieces'))).toHaveLength(1);
    for (const sql of ["insert into shops.lists (store, garment) values ('x', 'y')", 'delete from shops.pieces', "update shops.pieces set words = ''", "select public.save_list('jamesperse', 'trousers', '[]')", "select public.save_page('https://x.example/', '{}')", "select public.recent_lists('trousers', 1)"]) {
      await expect(me.run((db) => db.query(sql)), sql).rejects.toThrow(/permission denied/);
    }
    await expect(database.as('anon', null, (db) => db.query('select * from shops.pieces'))).rejects.toThrow(/permission denied/);
    await database.admin.query('delete from auth.sessions where id = $1', [me.claims.sessionId]);
    await expect(me.run((db) => db.query('select url from shops.pieces'))).rejects.toThrow();
  });
  test('has no column that could name a person', async () => {
    const columns = await database.admin.query<{ name: string }>("select column_name as name from information_schema.columns where table_schema = 'shops'");
    expect(columns.map((c) => c.name).filter((n) => /owner|user|email|search|job/.test(n))).toEqual([]);
  });
  test('a new list replaces the old one, and a failure or an empty answer takes nothing away', async () => {
    const left = async () => (await database.admin.query<{ t: string }>("select piece->>'title' as t from shops.pieces order by place")).map((r) => r.t);
    await keep('jamesperse', 'trousers', [piece('One'), piece('Two')]);
    await keep('jamesperse', 'trousers', [piece('Two'), piece('Three')]);
    expect(await left()).toEqual(['Two', 'Three']);
    await keep('jamesperse', 'trousers', null, 'The shop took too long to answer.');
    await keep('jamesperse', 'trousers', []);
    expect(await left()).toEqual(['Two', 'Three']);
    expect(await database.admin.query('select pieces from shops.lists')).toEqual([{ pieces: 2 }]);
    await keep('buckmason', 'trousers', [piece('Four', { url: 'https://www.buckmason.com/products/four' })]);
    expect(await left()).toHaveLength(3);
  });
});

describe('a store that suddenly lists far less', () => {
  const count = async () => (await database.admin.query<{ n: number }>('select count(*)::int as n from shops.pieces'))[0]!.n;
  test('keeps what was known for a week, and then lets it go', async () => {
    await keep('jcrew', 'trousers', Array.from({ length: 30 }, (_, i) => piece(`Pant ${i}`)));
    await keep('jcrew', 'trousers', [piece('Pant 1'), piece('New Pant')]);
    expect(await count()).toBe(31);
    await database.admin.query("update shops.pieces set seen_at = now() - interval '8 days'");
    await keep('jcrew', 'trousers', [piece('Pant 1'), piece('New Pant')]);
    expect(await count()).toBe(2);
  });
  test('while an ordinary change of range counts at once', async () => {
    await keep('jcrew', 'trousers', Array.from({ length: 30 }, (_, i) => piece(`Pant ${i}`)));
    await keep('jcrew', 'trousers', Array.from({ length: 12 }, (_, i) => piece(`Pant ${i}`)));
    expect(await count()).toBe(12);
  });
});

describe('a search', () => {
  test('answers at once from what is known, with price, sizes and stock, and asks nobody', async () => {
    await keep('jamesperse', 'trousers', [piece('Navy Field Pant'), piece('Olive Field Pant', colour('Olive')), piece('Cotton Jacket', { category: 'jacket' })]);
    await allFresh('trousers');
    const s = await search('navy pants under $200');
    expect(s.job).toMatchObject({ status: 'done', kind: 'search' });
    expect(s.live).toMatchObject([{ title: 'Navy Field Pant', store: { id: 'jamesperse', name: 'James Perse' }, priceFrom: 120, currency: 'USD', sizesInStock: ['30', '32'], availability: 'in_stock', match: 'confirmed', checkedAt: expect.any(String) }]);
    expect(await me.run(jobsToAsk)).toEqual([]);
  });
  test('shows what is known and has only the missing or old lists read again', async () => {
    await allFresh('jacket');
    await keep('jamesperse', 'jacket', [piece('Suede Jacket', { category: 'jacket' })]);
    await database.admin.query("update shops.lists set read_at = now() - interval '3 days', tried_at = now() - interval '3 days' where store = 'jamesperse'");
    await database.admin.query("update shops.lists set read_at = null, tried_at = now() where store = 'sunspel'");
    const s = await search('jacket');
    expect([s.job.status, titles(s)]).toEqual(['queued', ['Suede Jacket']]);
    const [job] = await database.admin.query<{ payload: { garment: string; lists: string[] } }>('select payload from app.jobs where id = $1', [s.job.id]);
    // Sunspel was tried a moment ago without success, so it is left in peace.
    expect(job!.payload).toMatchObject({ garment: 'jacket', lists: ['jamesperse'] });
  });
  test('shows new pieces while the reader is still at work, and is finished when the reader is', async () => {
    const s = await search('jacket');
    const { lease } = await reader<{ lease: string }>("public.claim_job($1, 'edge')", [s.job.id]);
    expect(titles(await me.run((db) => getSearch(db, s.job.id)))).toEqual([]);
    await keep('jamesperse', 'jacket', [piece('Suede Jacket', { category: 'jacket' })]);
    const during = await me.run((db) => getSearch(db, s.job.id));
    expect([during.job.status, titles(during)]).toEqual(['running', ['Suede Jacket']]);
    await reader('public.complete_job($1, $2, $3::jsonb)', [s.job.id, lease, JSON.stringify({ products: [], unverified: [], messages: ['Sunspel could not be read.'] })]);
    const after = await me.run(async (db) => { await finishJobs(db); return getSearch(db, s.job.id); });
    expect([after.job.status, titles(after)]).toEqual(['done', ['Suede Jacket']]);
    expect(after.messages).toContain('Sunspel could not be read.');
  });
  test('puts the pieces that carry the words first, and leaves out those that have none of them', async () => {
    const jacket = (title: string, text = '') => piece(title, { category: 'jacket', text });
    await keep('jamesperse', 'jacket', [jacket('Cotton Jacket'), jacket('Cafe Racer', 'Made of soft leather.'), jacket('Leather Biker Jacket'), jacket('Wool Coat')]);
    await allFresh('jacket');
    expect(titles(await search('leather biker jacket'))).toEqual(['Leather Biker Jacket', 'Cafe Racer']);
    // Nobody sells it, so the nearest there is, and the screen says what was asked.
    expect(titles(await search('velvet jacket'))).toHaveLength(4);
    expect((await search('velvet jacket')).messages.join(' ')).toContain('No piece mentions velvet');
  });
  test('mixes the stores, in the order each store gives', async () => {
    await keep('jamesperse', 'trousers', ['A', 'B', 'C'].map((t) => piece(`${t} Pant`)));
    await keep('buckmason', 'trousers', ['D', 'E'].map((t) => piece(`${t} Pant`, { url: `https://www.buckmason.com/products/${t}` })));
    await allFresh('trousers');
    expect(titles(await search('pants')).map((t) => t[0])).toEqual(['D', 'A', 'E', 'B', 'C']);
  });
  test('a store that was named is the only one, and a color is understood in the store’s words', async () => {
    await keep('jamesperse', 'trousers', [piece('Black Pant', colour('Black')), piece('Ecru Pant', colour('Ecru'))]);
    await keep('buckmason', 'trousers', [piece('Ivory Pant', { url: 'https://www.buckmason.com/products/i', ...colour('Ivory') })]);
    await allFresh('trousers');
    expect(titles(await search('cream pants')).sort()).toEqual(['Ecru Pant', 'Ivory Pant']);
    expect(titles(await search('cream pants from Buck Mason'))).toEqual(['Ivory Pant']);
  });
  test('names the size to start with, and puts what is sold out in that size last', async () => {
    const sizes = (stock: Record<string, 'in_stock' | 'out_of_stock'>): Partial<ListedPiece> => ({ variants: Object.entries(stock).map(([size, availability]) => ({ colour: 'Navy', size, price: 120, availability })) });
    await keep('jamesperse', 'trousers', [piece('Gone Pant', sizes({ 33: 'in_stock', 35: 'out_of_stock' })), piece('Letter Pant', sizes({ S: 'in_stock', M: 'in_stock' })), piece('Good Pant', sizes({ 33: 'in_stock', 35: 'in_stock' }))]);
    await allFresh('trousers');
    const label = async () => (await search('pants')).live.map((h) => [h.title, h.closestSize, h.verdict]);
    // Without a body record nothing is said about sizes.
    expect(await label()).toEqual([['Gone Pant', null, null], ['Letter Pant', null, null], ['Good Pant', null, null]]);
    await me.run((db) => createBody(db, { label: 'Invented', measuredOn: '2026-01-02', notes: '', data: { context: {}, values: { trouserWaist: 88.9 }, pairs: {}, unknown: [] } }));
    expect(await label()).toEqual([['Letter Pant', null, null], ['Good Pant', '35', null], ['Gone Pant', '35', null]]);
  });
  test('shows the color that was asked for', async () => {
    const both: Partial<ListedPiece> = {
      imageUrl: 'https://cdn.example/khaki.jpg', pictures: [{ colour: 'Khaki', imageUrl: 'https://cdn.example/khaki.jpg' }, { colour: 'Jet Black', imageUrl: 'https://cdn.example/black.jpg' }],
      variants: ['Khaki', 'Jet Black'].map((c) => ({ colour: c, size: '32', price: 120, availability: 'in_stock' })),
    };
    await keep('jamesperse', 'trousers', [piece('Chino', both)]);
    await allFresh('trousers');
    const picture = async (words: string) => (await search(words)).live[0]!.imageUrl;
    expect(await picture('black pants')).toBe('https://cdn.example/black.jpg');
    expect(await picture('pants')).toBe('https://cdn.example/khaki.jpg');
  });
  test('forgets what no store has listed for two weeks', async () => {
    await keep('jamesperse', 'trousers', [piece('Old Pant'), piece('New Pant')]);
    await allFresh('trousers');
    await database.admin.query("update shops.pieces set seen_at = now() - interval '15 days' where url like '%old-pant'");
    expect(titles(await search('pants'))).toEqual(['New Pant']);
  });
  test('a piece stays what its list says it is, also after its page was read', async () => {
    const harrington = piece('Reps Harrington', { category: 'jacket' });
    await keep('jamesperse', 'jacket', [harrington]);
    await allFresh('jacket');
    await database.admin.query('update shops.pieces set page = $1, page_at = now() where url = $2', [JSON.stringify({ ...page({ url: harrington.url, title: harrington.title }), category: 'tshirt' }), harrington.url]);
    expect(titles(await search('jackets'))).toEqual(['Reps Harrington']);
  });
  test('a rare fabric counts as much as a kind of garment, and a common one does not', async () => {
    const knit = (title: string, over: Partial<ListedPiece> = {}) => piece(title, { category: 'knitwear', ...over });
    await keep('jamesperse', 'knitwear', [knit('Ribbed Crew'), knit('Merino Wool Crew'), knit('Grade-A Cashmere Crew'), knit('Soft Cardigan', { composition: '100% cashmere' })]);
    await allFresh('knitwear');
    expect(titles(await search('cashmere sweater'))).toEqual(['Soft Cardigan', 'Grade-A Cashmere Crew']);
    // Many stores never say that a tee or a sweater is cotton, so those that do not stay in the list.
    expect(titles(await search('cotton sweater'))).toContain('Ribbed Crew');
  });
  test('where a store lists no color, its description decides who comes first', async () => {
    const plain = (title: string, text: string) => piece(title, { text, variants: [{ colour: '', size: '32', price: 120, availability: 'in_stock' }] });
    await keep('jamesperse', 'trousers', [plain('First Pant', 'A straight leg.'), plain('Second Pant', 'Straight leg in deep navy.'), piece('Third Pant')]);
    await allFresh('trousers');
    const s = await search('navy pants');
    expect(titles(s)).toEqual(['Third Pant', 'Second Pant', 'First Pant']);
    expect(s.live.map((h) => h.match)).toEqual(['confirmed', 'possible', 'possible']);
  });
  test('shows a piece once when the store lists each of its colors, and says which colors there are', async () => {
    const jacket = (name: string, slug: string, stock: 'in_stock' | 'out_of_stock' = 'in_stock') => piece('Suede Bomber Jacket', { category: 'jacket', url: `https://www.jamesperse.com/products/${slug}`, variants: [{ colour: name, size: 'M', price: 900, availability: stock }] });
    await keep('jamesperse', 'jacket', [jacket('Sand', 'bomber-sand', 'out_of_stock'), jacket('Navy', 'bomber-navy'), jacket('Black', 'bomber-black'), piece('Field Jacket', { category: 'jacket' })]);
    await allFresh('jacket');
    const s = await search('jacket');
    expect(titles(s)).toEqual(['Suede Bomber Jacket', 'Field Jacket']);
    // The one that can be bought stands for the others.
    expect(s.live[0]).toMatchObject({ url: 'https://www.jamesperse.com/products/bomber-navy', colours: ['Navy', 'Black', 'Sand'] });
  });
  test('puts what is sold out behind what only lacks a word of description', async () => {
    const sold: Partial<ListedPiece> = { variants: [{ colour: 'Navy', size: '32', price: 120, availability: 'out_of_stock' }] };
    await keep('jamesperse', 'trousers', [piece('Slim Pant', sold), piece('Field Pant')]);
    await allFresh('trousers');
    expect(titles(await search('slim pants'))).toEqual(['Field Pant', 'Slim Pant']);
  });
  test('does not call its own limit a count', async () => {
    const many = (from: number) => Array.from({ length: 210 }, (_, i) => piece(`Pant ${from + i}`));
    await keep('jamesperse', 'trousers', many(0));
    await keep('sunspel', 'trousers', many(1000).map((p) => ({ ...p, url: p.url.replace('jamesperse', 'sunspel') })));
    await allFresh('trousers');
    const s = await search('pants');
    expect(s.live).toHaveLength(60);
    expect(s.messages).toContain('These are the best 60 of many. Add a color, a price or a store to see others.');
  });
  test('offline mode asks nobody and shows only your own', async () => {
    await keep('jamesperse', 'trousers', [piece('Navy Pant')]);
    await me.run(async (db) => updatePreferences(db, { version: (await getPreferences(db)).version, offline: true }));
    const s = await search('pants');
    expect([s.job.status, s.live]).toEqual(['done', []]);
  });
});

describe('the fit', () => {
  const tee = (title: string) => piece(title, { category: 'tshirt', ...{ variants: [{ colour: 'Navy', size: 'M', price: 60, availability: 'in_stock' }] } });
  const full = Object.entries(IDEAL).map(([f, cm]) => measured(f, cm));
  const everlane = (title: string) => ({ ...tee(title), url: `https://www.everlane.com/products/${title.toLowerCase().replace(/\W+/g, '-')}`, brand: 'Everlane' });
  beforeEach(() => me.run((db) => importSeed(db, example)));

  test('is worked out from the piece’s own page once it was read, for everybody after that', async () => {
    await keep('everlane', 'tshirt', [everlane('Plain Tee'), everlane('Good Tee')]);
    await allFresh('tshirt');
    const s = await search('navy tee');
    // Everlane publishes measurements, and only on the page of each piece. So these two pages are read next.
    const [job] = await database.admin.query<{ payload: { lists: string[]; pages: string[] } }>('select payload from app.jobs where id = $1', [s.job.id]);
    expect([s.job.status, job!.payload.lists, job!.payload.pages.length]).toEqual(['queued', [], 2]);
    const good = page({ retailer: 'everlane', url: everlane('Good Tee').url, title: 'Good Tee', brand: 'Everlane', measurements: full, fetchedAt: new Date().toISOString() });
    expect(await reader<boolean>('public.save_page($1, $2::jsonb)', [good.url, JSON.stringify(good)])).toBe(true);
    await reader('public.save_page($1, null)', [everlane('Plain Tee').url]);
    const again = await search('navy tee under $90');
    expect(again.job.status).toBe('done');
    // The page was read after the list, so its price counts.
    expect(again.live[0]).toMatchObject({ title: 'Good Tee', closestSize: 'M', priceFrom: 40 });
    expect(['strong', 'try_first']).toContain(again.live[0]!.verdict);
    // The next day's list knows the price of that day, and the measurements stay.
    await keep('everlane', 'tshirt', [everlane('Plain Tee'), everlane('Good Tee')]);
    expect((await search('navy tee under $95')).live[0]).toMatchObject({ title: 'Good Tee', closestSize: 'M', priceFrom: 60, verdict: again.live[0]!.verdict });
  });
  test('the page reader is told addresses and a garment, and no word of the request', async () => {
    const s = await search('navy tee for my 96 cm chest, size M, under $80');
    const [job] = await database.admin.query<{ payload: object }>('select payload from app.jobs where id = $1', [s.job.id]);
    for (const word of ['96', 'chest', '"M"', 'navy', me.claims.userId, me.claims.email]) expect(JSON.stringify(job!.payload), word).not.toContain(word);
  });
});
