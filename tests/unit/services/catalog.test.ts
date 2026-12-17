import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { z } from 'zod';
import type { CategoryId } from '@/domain/categories';
import { STORE_MANIFESTS } from '@/retailers';
import type { ListedPiece } from '@/retailers/contract';
import type { Db } from '@/server/db/db';
import { toRow } from '@/server/search/catalog';
import { createBody } from '@/server/services/body';
import { finishJobs, jobsToAsk } from '@/server/services/jobs';
import { getSearch, startSearch } from '@/server/services/search';
import { saveImported } from '@/server/services/products';
import { importSeed } from '@/server/services/seed';
import { getPreferences, updatePreferences } from '@/server/services/settings';
import { searchFilters, searchView } from '@/contract/v1';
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
const STORES = STORE_MANIFESTS.filter((m) => m.retrieval.includes('http')).map((m) => m.id);
const search = (text: string, filters: Partial<z.input<typeof searchFilters>> = {}) => me.run((db) => startSearch(db, text, searchFilters.parse(filters)));
const look = (s: { job: { id: string } }, view: Partial<z.input<typeof searchView>> = {}) => me.run((db) => getSearch(db, s.job.id, searchView.parse(view)));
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

describe('a list that came only in part', () => {
  const state = async () => (await database.admin.query<{ n: number; fresh: boolean; tried: boolean; message: string }>("select (select count(*)::int from shops.pieces) as n, coalesce(read_at > now() - interval '20 hours', false) as fresh, tried_at > now() - interval '1 minute' as tried, message from shops.lists"))[0]!;
  test('adds what came, takes nothing away, and is read again soon', async () => {
    await keep('clubmonaco', 'jacket', ['Blazer', 'Coat', 'Parka'].map((t) => piece(t, { category: 'jacket' })));
    await database.admin.query("update shops.lists set read_at = now() - interval '2 days'");
    await keep('clubmonaco', 'jacket', [piece('Coat', { category: 'jacket' }), piece('Anorak', { category: 'jacket' })], 'The shop took too long to answer.');
    expect(await state()).toEqual({ n: 4, fresh: false, tried: true, message: 'The shop took too long to answer.' });
  });
  test('an empty answer is not trusted for a whole day', async () => {
    await keep('clubmonaco', 'jacket', []);
    expect(await state()).toMatchObject({ n: 0, fresh: false, tried: true });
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
  test('puts the pieces that carry the words first, and says how few they are', async () => {
    const jacket = (title: string, text = '') => piece(title, { category: 'jacket', text });
    await keep('jamesperse', 'jacket', [jacket('Cotton Jacket'), jacket('Cafe Racer', 'Made of soft leather.'), jacket('Leather Biker Jacket'), jacket('Wool Coat')]);
    await allFresh('jacket');
    const s = await search('leather biker jacket');
    expect(titles(s)).toEqual(['Leather Biker Jacket', 'Cafe Racer', 'Cotton Jacket', 'Wool Coat']);
    expect(s.live.map((h) => [h.match, h.notConfirmed])).toEqual([['confirmed', []], ['possible', ['biker']], ['possible', ['leather', 'biker']], ['possible', ['leather', 'biker']]]);
    expect(s.messages).toContain('Only 2 pieces mention leather or biker. The others are the nearest there are.');
    // Nobody sells it, so the nearest there is, and the screen says what was asked.
    expect(titles(await search('velvet jacket'))).toHaveLength(4);
    expect((await search('velvet jacket')).messages.join(' ')).toContain('No piece mentions velvet');
  });
  test('leaves the others out when plenty carry the words', async () => {
    await keep('jamesperse', 'jacket', [piece('Wool Coat', { category: 'jacket' }), ...Array.from({ length: 12 }, (_, i) => piece(`Leather Jacket ${i}`, { category: 'jacket' }))]);
    await allFresh('jacket');
    expect(titles(await search('leather jacket'))).not.toContain('Wool Coat');
    expect((await search('leather jacket')).messages).toEqual([]);
  });
  test('a hyphen makes no difference', async () => {
    const shirt = (title: string) => piece(title, { category: 'shirt' });
    await keep('jamesperse', 'shirt', [shirt('Tucked Down Shirt'), shirt('Oxford Button-Down Shirt')]);
    await allFresh('shirt');
    for (const words of ['button down shirt', 'button-down shirt']) expect(titles(await search(words))[0], words).toBe('Oxford Button-Down Shirt');
  });
  test('a brand is found wherever it stands in a long list', async () => {
    const many = (store: string) => Array.from({ length: 230 }, (_, i) => piece(`Pant ${i}`, { url: `https://www.${store}.com/products/${i}`, brand: 'House' }));
    await keep('ssense', 'trousers', many('ssense'));
    await keep('shopbop', 'trousers', [...many('shopbop'), piece('Curtis Pant', { url: 'https://www.shopbop.com/vp/1', brand: 'Theory' })]);
    await allFresh('trousers');
    expect(titles(await search('Theory pants'))).toEqual(['Curtis Pant']);
  });
  test('two designers with the same name for a piece stay two pieces', async () => {
    const by = (brand: string, price: number) => piece('Short Sleeve Knit', { category: 'knitwear', brand, url: `https://www.shopbop.com/vp/${price}`, ...colour('Navy', price) });
    await keep('shopbop', 'knitwear', [by('Theory', 250), by('Madewell', 60)]);
    await allFresh('knitwear');
    expect((await search('knitwear')).live.map((h) => h.brand).sort()).toEqual(['Madewell', 'Theory']);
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
  test('names the size that fits best, and puts what cannot fit or is sold out in that size behind', async () => {
    const sizes = (stock: Record<string, 'in_stock' | 'out_of_stock'>): Partial<ListedPiece> => ({ variants: Object.entries(stock).map(([size, availability]) => ({ colour: 'Navy', size, price: 120, availability })) });
    await keep('jamesperse', 'trousers', [piece('Gone Pant', sizes({ 28: 'in_stock', 34: 'out_of_stock' })), piece('Small Pant', sizes({ XS: 'in_stock', S: 'in_stock' })), piece('Good Pant', sizes({ 28: 'in_stock', 34: 'in_stock' }))]);
    await allFresh('trousers');
    const label = async () => (await search('pants')).live.map((h) => [h.title, h.fit && [h.fit.size, h.fit.soldOut, h.fit.basis], h.closestSize, h.verdict]);
    await me.run((db) => createBody(db, { label: 'Invented', measuredOn: '2026-01-02', notes: '', data: { context: {}, values: { trouserWaist: 88.9 }, pairs: {}, unknown: [] } }));
    const after = await label();
    expect(after[0]).toEqual(['Good Pant', ['34', false, expect.any(String)], '34', 'try_first']);
    expect(after.find((x) => x[0] === 'Gone Pant')).toEqual(['Gone Pant', ['34', true, expect.any(String)], '34', 'try_first']);
    expect(after.find((x) => x[0] === 'Small Pant')).toMatchObject(['Small Pant', [expect.any(String), false, expect.any(String)], expect.any(String), 'skip']);
  });
  test('names the waist alone where the length is yours to choose', async () => {
    const legs = (...sizes: [string, 'in_stock' | 'out_of_stock'][]): Partial<ListedPiece> => ({ variants: sizes.map(([size, availability]) => ({ colour: 'Navy', size, price: 120, availability })) });
    await keep('jamesperse', 'jeans', [piece('Jean', { category: 'jeans', ...legs(['35 30', 'out_of_stock'], ['35 32', 'in_stock'], ['36 32', 'in_stock']) })]);
    await allFresh('jeans');
    await me.run((db) => createBody(db, { label: 'Invented', measuredOn: '2026-01-02', notes: '', data: { context: {}, values: { trouserWaist: 88.9 }, pairs: {}, unknown: [] } }));
    expect((await search('jeans')).live[0]).toMatchObject({ fit: { size: '35', soldOut: false } });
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
    expect(titles(await search('cashmere sweater'))).toEqual(['Soft Cardigan', 'Grade-A Cashmere Crew', 'Ribbed Crew', 'Merino Wool Crew']);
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
  test('puts a price in another currency behind those that are surely within the limit, and one that is surely over it last', async () => {
    const euro = (title: string, price: number, over: Partial<ListedPiece> = {}): ListedPiece => piece(title, { currency: 'EUR', url: `https://www.piniparma.com/products/${title.toLowerCase().replace(/\W+/g, '-')}`, variants: [{ colour: 'Navy', size: '32', price, availability: 'in_stock' }], ...over });
    await keep('piniparma', 'trousers', [euro('Slim Pant', 650), euro('Slim Cheap Pant', 100)]);
    await keep('jamesperse', 'trousers', [piece('Slim Dollar Pant', colour('Navy', 590)), piece('Field Pant', colour('Navy', 300))]);
    await allFresh('trousers');
    const s = await search('slim pants under $600');
    expect(titles(s)).toEqual(['Slim Dollar Pant', 'Field Pant', 'Slim Cheap Pant', 'Slim Pant']);
    // Without a limit the currency changes nothing.
    expect(titles(await search('slim pants')).at(-1)).toBe('Field Pant');
  });
  test('a piece keeps the condition that its list gives', async () => {
    await keep('jamesperse', 'trousers', [piece('Old Pant', { condition: 'used' }), piece('New Pant')]);
    await allFresh('trousers');
    const of = async (condition: 'new' | 'used' | 'any') => (await search('pants', { condition })).live.map((h) => [h.title, h.condition]);
    expect(await of('new')).toEqual([['New Pant', 'new']]);
    expect((await of('any')).sort()).toEqual([['New Pant', 'new'], ['Old Pant', 'used']]);
  });
  test('counts everything, also what was not sent, and gives more when asked', async () => {
    const many = (from: number) => Array.from({ length: 210 }, (_, i) => piece(`Pant ${from + i}`));
    await keep('jamesperse', 'trousers', many(0));
    await keep('sunspel', 'trousers', many(1000).map((p) => ({ ...p, url: p.url.replace('jamesperse', 'sunspel') })));
    await allFresh('trousers');
    const s = await search('pants');
    expect(s.live).toHaveLength(60);
    expect(s).toMatchObject({ total: 420, found: 420 });
    const more = await look(s, { limit: '120', sort: 'brand' });
    expect(more.live).toHaveLength(120);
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
  test('where the list has no sizes, its price still counts, and stock that was seen days ago is no longer promised', async () => {
    const bare = (price: number, availability: 'in_stock' | 'out_of_stock' | 'unknown' = 'unknown') => ({ ...everlane('Good Tee'), variants: [{ colour: 'Navy', size: '', price, availability }] });
    await keep('everlane', 'tshirt', [bare(95)]);
    await allFresh('tshirt');
    const read = page({ retailer: 'everlane', url: bare(95).url, title: 'Good Tee', brand: 'Everlane', measurements: full, fetchedAt: new Date().toISOString() });
    await reader('public.save_page($1, $2::jsonb)', [read.url, JSON.stringify({ ...read, variants: read.variants.map((v) => ({ ...v, price: 95 })) })]);
    await keep('everlane', 'tshirt', [bare(60)]);
    expect((await search('navy tee under $80')).live[0]).toMatchObject({ priceFrom: 60, sizesInStock: ['M'], closestSize: 'M' });
    await database.admin.query("update shops.pieces set page_at = now() - interval '5 days'");
    expect((await search('navy tee under $81')).live[0]).toMatchObject({ priceFrom: 60, sizesInStock: [], availability: 'unknown', closestSize: 'M' });
    await keep('everlane', 'tshirt', [bare(60, 'out_of_stock')]);
    expect((await search('navy tee under $82')).live[0]).toMatchObject({ availability: 'out_of_stock' });
  });
  test('a page that could not be read is tried again the next day, and a good one after two weeks', async () => {
    await keep('everlane', 'tshirt', [everlane('Plain Tee')]);
    await allFresh('tshirt');
    const { url } = everlane('Plain Tee');
    let words = 100;
    const asksFor = async () => (await database.admin.query<{ p: string[] | null }>("select payload->'pages' as p from app.jobs where id = $1", [(await search(`navy tee under $${words++}`)).job.id]))[0]!.p ?? [];
    await reader('public.save_page($1, null)', [url]);
    expect(await asksFor()).toEqual([]);
    await database.admin.query("update shops.pieces set page_at = now() - interval '2 days'");
    expect(await asksFor()).toEqual([url]);
    await reader('public.save_page($1, $2::jsonb)', [url, JSON.stringify(page({ retailer: 'everlane', url, title: 'Plain Tee' }))]);
    await database.admin.query("update shops.pieces set page_at = now() - interval '2 days'");
    expect(await asksFor()).toEqual([]);
    await database.admin.query("update shops.pieces set page_at = now() - interval '15 days'");
    expect(await asksFor()).toEqual([url]);
  });
  test('the page reader is told addresses and a garment, and no word of the request', async () => {
    const s = await search('navy tee for my 96 cm chest, size M, under $80');
    const [job] = await database.admin.query<{ payload: object }>('select payload from app.jobs where id = $1', [s.job.id]);
    for (const word of ['96', 'chest', '"M"', 'navy', me.claims.userId, me.claims.email]) expect(JSON.stringify(job!.payload), word).not.toContain(word);
  });
});

describe('a store that only opens in a real browser', () => {
  const tee = (over: Partial<ListedPiece> = {}): ListedPiece => piece('Cotton T-shirt', {
    url: 'https://www.massimodutti.com/us/cotton-t-shirt-l00123456', brand: 'Massimo Dutti', category: 'tshirt', condition: 'new', composition: '100% cotton',
    variants: [{ colour: 'White', size: 'M', price: 60, availability: 'in_stock' }], ...over,
  });
  test('is found like any other once its list is here, and nobody on the server is sent to it', async () => {
    await allFresh('tshirt');
    await keep('massimodutti', 'tshirt', [tee()]);
    const s = await search('massimo dutti tee');
    expect(titles(s)).toEqual(['Cotton T-shirt']);
    expect(s.live[0]).toMatchObject({ store: { id: 'massimodutti', name: 'Massimo Dutti' }, priceFrom: 60, sizesInStock: ['M'], condition: 'new' });
    expect(s.job.status).toBe('done');
    expect(s.messages.join(' ')).not.toMatch(/cannot search/);
  });
  test('says so while its list was never read', async () => {
    await allFresh('tshirt');
    expect((await search('zara tee')).messages.join(' ')).toMatch(/Zara opens only in a browser window, and its list is not here yet/);
  });
  test('is scored at once when its list carries the numbers of the size guide', async () => {
    await me.run(async (db) => { await importSeed(db, example); });
    await allFresh('tshirt');
    const about = 'Garment measurements. The contours have been calculated by measuring the garment flat and multiplying each measurement by two.';
    await keep('massimodutti', 'tshirt', [tee({ chart: { about, rows: [['Size', 'Chest/bust', 'Back length', 'Shoulder width', 'Sleeve length'], ['M', `${IDEAL.chest * 2} cm`, '67 cm', `${IDEAL.shoulder} cm`, `${IDEAL.sleeveLength} cm`]] } })]);
    const [hit] = (await search('massimo dutti tee')).live;
    expect(hit!.verdict).not.toBeNull();
    expect(hit!.closestSize).toBe('M');
  });
});

describe('sorting and narrowing what was found', () => {
  const at = (store: string, title: string, price: number, over: Partial<ListedPiece> = {}) => piece(title, { url: `https://www.${store}.com/products/${title.toLowerCase().replace(/\W+/g, '-')}`, brand: store === 'vince' ? 'Vince' : 'James Perse', ...colour('Navy', price), ...over });
  const shelf = async () => {
    await keep('jamesperse', 'trousers', [at('jamesperse', 'Field Pant', 180), at('jamesperse', 'Twill Pant', 90, { ...colour('Black', 90) })]);
    await keep('vince', 'trousers', [at('vince', 'Wool Pant', 300), at('vince', 'Worn Pant', 40, { condition: 'used' })]);
    await allFresh('trousers');
    return search('pants');
  };
  test('looks at every piece on the shelf, and nobody is asked again', async () => {
    const s = await shelf();
    const jobs = () => database.admin.query('select id from app.jobs');
    const before = (await jobs()).length;
    expect(titles(await look(s, { sort: 'price_up' }))).toEqual(['Worn Pant', 'Twill Pant', 'Field Pant', 'Wool Pant']);
    expect(titles(await look(s, { sort: 'price_down', condition: 'new' }))).toEqual(['Wool Pant', 'Field Pant', 'Twill Pant']);
    expect(titles(await look(s, { stores: 'vince', max: '100' }))).toEqual(['Worn Pant']);
    expect(await jobs()).toHaveLength(before);
  });
  test('used pieces are there without being asked for, and say what they are', async () => {
    const s = await shelf();
    expect(s.live.find((h) => h.title === 'Worn Pant')!.condition).toBe('used');
    expect(s.facets.conditions).toEqual([{ value: 'new', label: 'New', count: 3 }, { value: 'used', label: 'Used', count: 1 }]);
    expect(titles(await search('brand new pants'))).not.toContain('Worn Pant');
  });
  test('a piece the person has saved takes its place in the order', async () => {
    const s = await shelf();
    await me.run((db) => saveImported(db, page({ title: 'My Pant', category: 'trousers', url: 'https://shop.example/mine', variants: [{ colour: 'Navy', size: '32', price: 100, currency: 'USD', availability: 'in_stock', note: '', url: 'https://shop.example/mine' }] })));
    expect((await look(s)).saved.map((h) => h.title)).toEqual(['My Pant']);
    expect(titles(await look(s))).not.toContain('My Pant');
    expect(titles(await look(s, { sort: 'price_up' }))).toEqual(['Worn Pant', 'Twill Pant', 'My Pant', 'Field Pant', 'Wool Pant']);
  });
  test('what the shelf keeps in memory is renewed with every write', async () => {
    await shelf();
    await keep('vince', 'trousers', [at('vince', 'Newer Pant', 20)]);
    expect(titles(await look(await search('vince pants'), { sort: 'price_up' }))).toEqual(['Newer Pant']);
  });
  test('and is not given to someone whose session has ended', async () => {
    await shelf();
    await database.admin.query('delete from auth.sessions where id = $1', [me.claims.sessionId]);
    await expect(search('pants')).rejects.toThrow();
  });
});

describe('a long list that was read at home', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => piece(`Long Pant ${i}`));
  test('is kept whole, up to a thousand pieces', async () => {
    await keep('jamesperse', 'trousers', many(640));
    expect((await database.admin.query<{ n: number }>("select count(*)::int as n from shops.pieces where store = 'jamesperse'"))[0]!.n).toBe(640);
    await expect(keep('jamesperse', 'trousers', many(1001))).rejects.toThrow(/too large/);
  });
});
