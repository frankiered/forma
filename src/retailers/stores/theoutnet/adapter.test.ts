import { describe, expect, it } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import outnet from './adapter';
import { URL_OUTNET, advised, listed, page, section } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html: string) => outnet.parse([{ url: URL_OUTNET, text: html, kind: 'page' }], URL_OUTNET, at);

const listNet = (pages: Record<string, string | FetchProblem>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (address) => {
      calls.push(address);
      const answer = pages[address] ?? new FetchProblem('not_found', 'No page');
      if (answer instanceof FetchProblem) throw answer;
      return { url: address, status: 200, contentType: 'text/html', text: answer, bytes: new Uint8Array(), fetchedAt: at };
    },
  };
};

describe('theoutnet', () => {
  it('owns its host and drops tracking from the address', () => {
    expect(outnet.matches(new URL(URL_OUTNET))).toBe(true);
    expect(outnet.matches(new URL('https://theoutnet.com.evil.example/x'))).toBe(false);
    expect(outnet.canonical(new URL(`${URL_OUTNET}?Shirt+Size=M&utm_source=x`))).toBe(URL_OUTNET);
    expect(outnet.canonical(new URL(URL_OUTNET.replace('www.', '')))).toBe(URL_OUTNET);
  });
  it('keeps brand apart from the store and reads the current price', () => {
    const p = parse(page());
    expect(p.retailer).toBe('theoutnet');
    expect(p.brand).toBe('Sample Brand');
    expect(p.country).toBe('US');
    expect(p.condition).toBe('new');
    expect(p.variants.every((v) => v.price === 98 && v.currency === 'USD')).toBe(true);
  });
  it('reads size, colour and stock from each offer address', () => {
    expect(parse(page()).variants.map((v) => [v.colour, v.size, v.availability])).toEqual([
      ['Off White', 'XL', 'out_of_stock'], ['Off White', 'M', 'in_stock'], ['Off White', 'S', 'in_stock'],
    ]);
  });
  it('leaves size empty when the address does not name one, and ignores model text', () => {
    const p = parse(page('Lot'));
    expect(p.variants.every((v) => v.size === '')).toBe(true);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
    expect(p.composition).toBe('');
  });
  it('reads the advice on the fit in English and leaves the model out', () => {
    const advice = 'Fits small to size, take one size larger than normal\nDesigned for a regular fit\nModel is 185cm/ 6\'1" and is wearing a Medium';
    expect(parse(advised(page(), ['Das Model ist 185 cm groß und trägt die Größe Medium.', advice])).fitText).toBe('Fits small to size, take one size larger than normal. Designed for a regular fit');
    expect(parse(advised(page(), ['Model is 185cm and is wearing a Medium'])).fitText).toBe('');
    expect(parse(page()).fitText).toBe('');
  });
  it('names the last size of a piece, whose address does not', () => {
    const last = page('Lot', [['L', 'InStock']]);
    expect(parse(advised(last, ['Designed for a regular fit'])).variants.map((v) => [v.size, v.availability])).toEqual([['L', 'in_stock']]);
    expect(parse(last).variants.map((v) => v.size)).toEqual(['']);
  });
  const jeans = 'https://theoutnet.com/en-us/men/clothing/jeans?filter.available=true';
  it('lists a piece with its maker, sizes, stock and color, and leaves another garment out', async () => {
    const [s30, s32] = [{ size: '30', colour: 'Dark blue', stock: true }, { size: '32', colour: 'Dark blue', stock: false }];
    const net = listNet({ [jeans]: section([listed('sample-jeans', 'Sample Slim-Fit Jeans', { 'Waist Size': [s30, s32], Color: [s30] }), listed('sample-jacket', 'Sample Denim Jacket', { Color: [s30] })]) });
    expect(await outnet.lists!.read(net, 'jeans')).toEqual([{
      url: 'https://www.theoutnet.com/en-us/products/sample-jeans', title: 'Sample Slim-Fit Jeans', brand: 'Sample Brand', category: 'jeans', currency: 'USD', text: 'Clothing', imageUrl: 'https://img.example.net/sample-jeans.jpg',
      variants: [{ colour: 'Dark Blue', size: '30', price: 98, availability: 'in_stock' }, { colour: 'Dark Blue', size: '32', price: 98, availability: 'out_of_stock' }],
    }]);
    expect(net.calls).toEqual([jeans]);
  });
  it('gives a picture for each color, and says where sizes of a color are not listed', async () => {
    const [black, black32, white] = [{ size: '30', colour: 'Black', stock: true }, { size: '32', colour: 'Black', stock: true }, { size: '30', colour: 'White', stock: true, price: '57.0' }];
    const [piece] = await outnet.lists!.read(listNet({ [jeans]: section([listed('two-colors', 'Sample Jeans', { 'Waist Size': [black, black32], Color: [black, white] })]) }), 'jeans');
    expect(piece!.pictures).toEqual([{ colour: 'Black', imageUrl: 'https://img.example.net/black.jpg' }, { colour: 'White', imageUrl: 'https://img.example.net/white.jpg' }]);
    expect(piece!.variants.map((v) => [v.colour, v.size, v.price, v.availability])).toEqual([['Black', '30', 98, 'in_stock'], ['Black', '32', 98, 'in_stock'], ['White', '30', 57, 'in_stock'], ['Black', '', 98, 'unknown'], ['White', '', 57, 'unknown']]);
  });
  it('keeps the inseam apart from the waist', async () => {
    const pair = { size: '32', length: '34', colour: 'Blue', stock: true };
    const [piece] = await outnet.lists!.read(listNet({ [jeans]: section([listed('long', 'Sample Jeans', { 'Waist Size': [pair], 'Inseam Length': [pair] })]) }), 'jeans');
    expect(piece!.variants).toEqual([{ colour: 'Blue', size: '32', length: '34', price: 98, availability: 'in_stock' }]);
  });
  it('asks for three pages at most', async () => {
    const one = (handle: string) => listed(handle, 'Sample Jeans', { Color: [{ size: '30', colour: 'Blue', stock: true }] });
    const next = `${jeans}&direction=next&cursor=abc%3D`;
    const net = listNet({ [jeans]: section([one('a')], 'abc='), [next]: section([one('b')], 'abc=') });
    expect((await outnet.lists!.read(net, 'jeans')).map((p) => p.url.split('/').at(-1))).toEqual(['a', 'b']);
    expect(net.calls).toEqual([jeans, next, next]);
  });
  it('lists nothing from an unexpected page and asks nothing more after a refusal', async () => {
    expect(await outnet.lists!.read(listNet({ [jeans]: '<html><body>Back soon</body></html>' }), 'jeans')).toEqual([]);
    const refused = listNet({ 'https://theoutnet.com/en-us/men/clothing/knitwear?filter.available=true': new FetchProblem('blocked', 'No') });
    await expect(outnet.lists!.read(refused, 'knitwear')).rejects.toThrow('No');
    expect(refused.calls).toHaveLength(1);
  });
});
