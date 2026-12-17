import { describe, expect, test } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { parseChart } from '@/server/import/chart';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { collectionFile, page, productFile } from './fixture';

const b = 'https://www.clubmonaco.com';
const handle = 'sample-short-sleeve-t-shirt-123456789-110';
const at = '2026-01-02T00:00:00.000Z';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (url: string) => {
      calls.push(url);
      if (pages[url] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: new TextEncoder().encode(pages[url]!), fetchedAt: at };
    },
  };
};

describe('Club Monaco', () => {
  test('matches its own hosts only and keeps one address per product', () => {
    expect(adapter.matches(new URL(`${b}/products/${handle}`))).toBe(true);
    expect(adapter.matches(new URL('https://notclubmonaco.com/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${b}/products/${handle}?variant=11&utm_source=x`))).toBe(`${b}/products/${handle}`);
  });
  test('reads sizes, stock and price from the product file and the color from the page data', async () => {
    const net = fakeNet({ [`${b}/products/${handle}.js`]: productFile, [`${b}/products/${handle}`]: page });
    const p = adapter.parse(await adapter.read!(net, `${b}/products/${handle}`, {}), `${b}/products/${handle}`, at);
    expect(p).toMatchObject({ title: 'Sample Short-Sleeve T-Shirt', brand: 'Club Monaco', category: 'tshirt', currency: 'USD', country: 'US', composition: '100% cotton' });
    expect(p.variants).toHaveLength(3);
    expect(p.variants).toContainEqual(expect.objectContaining({ colour: 'Grey', size: 'M', availability: 'out_of_stock', price: 38 }));
    expect(p.variants).toContainEqual(expect.objectContaining({ colour: 'Grey', size: 'L', availability: 'in_stock' }));
  });
  test('a page without a size table claims no measurements', async () => {
    const net = fakeNet({ [`${b}/products/${handle}.js`]: productFile, [`${b}/products/${handle}`]: page });
    const p = adapter.parse(await adapter.read!(net, `${b}/products/${handle}`, {}), `${b}/products/${handle}`, at);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
  test('the color stays empty when the page does not name it', () => {
    const p = adapter.parse([{ url: `${b}/products/${handle}`, text: productFile, kind: 'data' }], `${b}/products/${handle}`, at);
    expect(p.variants.every((v) => v.colour === '')).toBe(true);
  });
  test('lists men\'s pieces, with the closest color name among the tags, and waist and length apart', async () => {
    const shop: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: collectionFile, bytes: new Uint8Array(), fetchedAt: at }) };
    const read = (garment: CategoryId) => adapter.lists!.read(shop, garment);
    const tees = await read('tshirt');
    expect(tees).toHaveLength(1);
    expect(tees[0]).toMatchObject({ url: `${b}/products/sample-tee-795000001-410`, title: 'Sample Tee', brand: 'Club Monaco', currency: 'USD', composition: '100% cotton' });
    expect(tees[0]!.variants).toEqual([{ colour: 'Dark Navy', size: 'S', price: 98, availability: 'in_stock' }, { colour: 'Dark Navy', size: 'M', price: 98, availability: 'out_of_stock' }]);
    expect((await read('trousers')).map((p) => p.variants)).toEqual([[{ colour: '', size: '32', length: '30', price: 98, availability: 'in_stock' }]]);
    expect((await read('jacket')).map((p) => [p.title, p.variants[0]!.colour, p.variants[0]!.size, p.variants[0]!.length])).toEqual([['Sample Blazer', 'Charcoal', '40', 'Regular']]);
    expect((await read('knitwear')).map((p) => p.title)).toEqual(['Merino Crew']);
    expect([...(await read('shirt')), ...(await read('shorts'))]).toEqual([]);
  });
  test('the numbers in a description stay with the one size that they are for', async () => {
    const shop: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: collectionFile, bytes: new Uint8Array(), fetchedAt: at }) };
    const [pant] = await adapter.lists!.read(shop, 'trousers');
    expect(pant!.chart!.rows).toEqual([['Size', 'Rise', 'Inseam', 'Leg opening'], ['32', '10½ in', '31 in', '13.5 in']]);
    const read = parseChart(pant!.chart!.rows, { category: 'trousers', context: pant!.chart!.about, knownSizes: ['32'] });
    expect(read.measurements.map((m) => [m.size, m.field, m.cm])).toEqual([['32', 'frontRise', 26.67], ['32', 'inseam', 78.74], ['32', 'legOpening', 17.145]]);
    const [knit] = await adapter.lists!.read(shop, 'knitwear');
    expect(knit!.chart!.rows).toEqual([['Size', 'Body Length from High Point Shoulder'], ['M', '27 1/4 in']]);
    // The blazer comes in 36 to 44, and its number is for a size M. The tee gives none.
    expect((await adapter.lists!.read(shop, 'jacket'))[0]!.chart).toBeUndefined();
    expect((await adapter.lists!.read(shop, 'tshirt'))[0]!.chart).toBeUndefined();
  });
  test('a product page reads the numbers in its description too', () => {
    const tee = JSON.stringify({ ...(JSON.parse(productFile) as object), description: '<li>Straight fit with a 27.5&rdquo; length; based on a size M</li>' });
    const p = adapter.parse([{ url: `${b}/products/${handle}`, text: tee, kind: 'data' }], `${b}/products/${handle}`, at);
    expect(p.measurements.map((m) => [m.size, m.field, m.cm])).toEqual([['M', 'frontLength', 69.85]]);
  });
  test('a product page gives the same garment as the list', () => {
    const crew = JSON.stringify({ ...(JSON.parse(productFile) as object), title: 'Merino Crew', type: 'Men-Sweaters' });
    expect(adapter.parse([{ url: `${b}/products/${handle}`, text: crew, kind: 'data' }], `${b}/products/${handle}`, at).category).toBe('knitwear');
  });
  test('a page in place of the list is no list', async () => {
    const shop: Net = { get: async (url) => ({ url, status: 200, contentType: 'text/html', text: '<html>Back soon</html>', bytes: new Uint8Array(), fetchedAt: at }) };
    await expect(adapter.lists!.read(shop, 'shirt')).rejects.toThrow(/could not be understood/);
  });
});
