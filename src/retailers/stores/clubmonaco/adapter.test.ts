import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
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
  test('discover reads one collection file and returns only men\'s tees as links', async () => {
    const net = fakeNet({ [`${b}/collections/mens-tees-shirts-sweaters/products.json?limit=40`]: collectionFile });
    const found = await adapter.discover!(net, parseRequest('grey tee'));
    expect(found.map((c) => c.url)).toEqual([`${b}/products/${handle}`, `${b}/products/sample-pocket-tee-222-410`]);
    expect(net.calls).toHaveLength(1);
  });
});
