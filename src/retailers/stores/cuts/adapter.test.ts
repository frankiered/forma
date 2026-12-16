import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { pack, product, search } from './fixture';

const b = 'https://www.cutsclothing.com';
const at = '2026-01-02T00:00:00.000Z';
const address = `${b}/products/sample-tee-chalk`;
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

describe('Cuts', () => {
  test('matches its own host only and keeps one address per product', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://cutsclothing.com.evil.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${address}?variant=2&utm_source=x`))).toBe(address);
  });
  test('reads one page: colour, sizes from the stock keeping units, stock, price and fabric', async () => {
    const net = fakeNet({ [address]: product });
    const p = adapter.parse(await adapter.read!(net, address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'cuts', brand: 'Cuts', composition: '62% polyester, 33% cotton, & 5% spandex', category: 'tshirt' });
    expect(p.variants.map((v) => [v.colour, v.size, v.availability, v.price])).toEqual([['Chalk', 'S', 'in_stock', 38], ['Chalk', 'M', 'out_of_stock', 38], ['Chalk', 'XL', 'in_stock', 38], ['Chalk', '', 'in_stock', 38]]);
    expect(p.variants[1]!.url).toBe(`${address}?variant=2`);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
    expect(net.calls).toHaveLength(1);
  });
  test('says a pack is not a single tee and keeps the listed price', () => {
    const p = adapter.parse([{ url: address, text: pack, kind: 'page' }], address, at);
    expect(p.notes.some((n) => /pack/i.test(n) && /not a single/i.test(n))).toBe(true);
    expect(p.variants[0]!.price).toBe(38);
  });
  test('discover uses one search request and returns only product links on its own host', async () => {
    const net = fakeNet({ [`${b}/search?q=chalk%20tee`]: search });
    const found = await adapter.discover!(net, parseRequest('chalk tee'));
    expect(found.map((c) => c.url)).toEqual([`${b}/products/sample-tee-chalk`, `${b}/products/black-crew-curve-hem`]);
    expect(net.calls).toHaveLength(1);
  });
});
