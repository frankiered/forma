import { describe, expect, it } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import geartrade from './adapter';
import { URL_GT, dataFile, jackets, page, pants, shorts, tees } from './fixture';

const at = '2026-12-17T00:00:00Z';
const answer = (url: string, text: string) => ({ url, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at });
const net: Net = { get: async (url) => answer(url, url.includes('/mens-jackets/') ? jackets : url.includes('/mens-casual-pants/') ? pants : url.includes('/mens-t-shirts') ? tees : url.includes('/mens-shorts/') ? shorts : '{"products":[]}') };

describe('geartrade', () => {
  it('owns its host', () => {
    expect(geartrade.matches(new URL(URL_GT))).toBe(true);
    expect(geartrade.canonical(new URL(`${URL_GT}?variant=31`))).toBe(URL_GT);
  });
  it('names the maker from the shop\'s own brand tag, not the shop', async () => {
    const pieces = await geartrade.lists!.read(net, 'jacket');
    expect(pieces[0]).toMatchObject({ url: URL_GT, title: "Test Ridge Rain Jacket - Men's", brand: 'Test Ridge', category: 'jacket', currency: 'USD', condition: 'used', composition: '100% nylon' });
    expect(pieces[0]!.text).toMatch(/^Condition: Good\. Men's Rain Jackets/);
  });
  it('leaves out women\'s pieces, snow suits and hoodies from the jackets', async () => {
    expect((await geartrade.lists!.read(net, 'jacket')).map((p) => p.url.split('-').at(-1))).toEqual(['1000001', '6', '7']);
  });
  it('tells new with tags from used, and leaves a sales sample open', async () => {
    const [, tagged, sample] = await geartrade.lists!.read(net, 'jacket');
    expect(tagged!.condition).toBe('new');
    expect(sample).not.toHaveProperty('condition');
  });
  it('reads the sizes as the shop writes them', async () => {
    expect((await geartrade.lists!.read(net, 'jacket'))[0]!.variants).toEqual([{ colour: 'Blue', size: 'L', price: 65, availability: 'in_stock' }]);
    const [tour, odd, ...more] = await geartrade.lists!.read(net, 'trousers');
    expect(more, 'jeans among the casual pants').toEqual([]);
    expect(tour!.variants[0]).toMatchObject({ size: '32', length: '30' });
    expect(odd!.variants[0]!.size).toBe('');
  });
  it('puts the fit and the faults of the piece before the advertisement, and says when the size is a guess', async () => {
    expect((await geartrade.lists!.read(net, 'tshirt'))[0]!.text).toMatch(/^Condition: Good\. Men's T-Shirts - Short Sleeve\. Relaxed fit\. Light pilling\. 100% cotton\. Short sleeve\. Words of an advertisement/);
    expect((await geartrade.lists!.read(net, 'jacket'))[0]!.text).toMatch(/The shop estimated the size/);
  });
  it('brings the numbers of this piece as a chart, and not those of another size', async () => {
    const [tee, other] = await geartrade.lists!.read(net, 'tshirt');
    expect(tee!.chart!.rows).toEqual([['Size', 'Pit to pit', 'Back length'], ['L', '21 in', '28 1/4 in']]);
    expect(tee!.chart!.about).toMatch(/lying flat/);
    expect(other).not.toHaveProperty('chart');
  });
  it('finds the size of a piece without a label among the facts, and the inseam in the name of the shorts', async () => {
    const [guessed, named] = await geartrade.lists!.read(net, 'shorts');
    expect(guessed).toMatchObject({ variants: [{ size: '36' }], chart: { rows: [['Size', 'Inseam'], ['36', '9 in']] } });
    expect(named).toMatchObject({ variants: [{ size: 'M' }], chart: { rows: [['Size', 'Inseam'], ['M', '7 in']] } });
  });
  it('goes on when one collection is gone, and asks nothing more after a refusal', async () => {
    const asked: string[] = [];
    const failing = (code: 'not_found' | 'blocked'): Net => ({ get: async (url) => { asked.push(url); if (asked.length === 1) throw new FetchProblem(code, 'No.'); return answer(url, jackets); } });
    expect(await geartrade.lists!.read(failing('not_found'), 'knitwear')).toHaveLength(1);
    asked.length = 0;
    await expect(geartrade.lists!.read(failing('blocked'), 'knitwear')).rejects.toThrow('No.');
    expect(asked).toHaveLength(1);
  });
  it('says when an answer is no list', async () => {
    const said: string[] = [];
    await expect(geartrade.lists!.read({ get: async (url) => answer(url, '<html>moved</html>') }, 'shorts', (why) => said.push(why))).rejects.toThrow(/could not be understood/);
    expect(said).toHaveLength(1);
  });
  it('reads one piece from its own page', () => {
    const p = geartrade.parse([{ url: URL_GT, text: dataFile, kind: 'data' }, { url: URL_GT, text: page, kind: 'page' }], URL_GT, at);
    expect(p).toMatchObject({ brand: 'Test Ridge', category: 'jacket', condition: 'used', currency: 'USD', variants: [{ size: 'L', colour: 'Blue', price: 65, availability: 'in_stock' }], measurements: [] });
    expect(p.notes.join(' ')).toMatch(/condition as Good/);
  });
});
