import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { page, pack, search, single } from './fixture';

const b = 'https://www.trueclassictees.com';
const at = '2026-01-02T00:00:00.000Z';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (url: string) => {
      calls.push(url);
      if (pages[url] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: new Uint8Array(), fetchedAt: at };
    },
  };
};
const read = async (handle: string, file: string) => {
  const address = `${b}/products/${handle}`;
  return adapter.parse(await adapter.read!(fakeNet({ [`${address}.js`]: file, [address]: page }), address, {}), address, at);
};

describe('True Classic', () => {
  test('matches its own host only', () => {
    expect(adapter.matches(new URL(`${b}/products/a`))).toBe(true);
    expect(adapter.matches(new URL('https://trueclassictees.com.evil.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${b}/collections/all/products/a?utm_source=x`))).toBe(`${b}/products/a`);
  });
  test('keeps Regular and Tall as lengths, never merged with the size', async () => {
    const p = await read('sample-crew-neck-tee', single);
    expect(p).toMatchObject({ brand: 'True Classic', category: 'tshirt', composition: '60% combed ringspun cotton/40% polyester' });
    expect(p.variants.map((v) => [v.size, v.length, v.availability])).toEqual([['M', 'Regular', 'in_stock'], ['M', 'Tall', 'out_of_stock'], ['L', 'Tall', 'in_stock']]);
    expect(p.notes.some((n) => /pack/i.test(n) || /not clear/.test(n))).toBe(false);
  });
  test('says a pack is not a single tee and keeps the listed price', async () => {
    const p = await read('sample-6-pack', pack);
    expect(p.notes.some((n) => /multi-pack/i.test(n) && /not a single tee/i.test(n))).toBe(true);
    expect(p.variants[0]!.price).toBe(99.99);
  });
  test('the weight and height tiles are not a body chart or a garment chart', async () => {
    const p = await read('sample-crew-neck-tee', single);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
    expect(p.notes.some((n) => /weight/i.test(n))).toBe(true);
  });
  test('discover makes one search request and keeps product links on its own host', async () => {
    const net = fakeNet({ [`${b}/search?q=white%20tee`]: search });
    const found = await adapter.discover!(net, parseRequest('white tee'));
    expect(found.map((c) => c.url)).toEqual([`${b}/products/white-crew-neck-tee`, `${b}/products/navy-tall-tee`]);
    expect(net.calls).toHaveLength(1);
  });
});
