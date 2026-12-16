import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { empty, listing, page } from './fixture';

const b = 'https://www.jcrew.com';
const at = '2026-01-02T00:00:00.000Z';
const address = `${b}/p/mens/categories/clothing/tshirts-and-polos/t-shirts/sample-tee/XX101`;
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

describe('J.Crew', () => {
  test('matches its own host only and drops the query', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://jcrew.com.evil.example/p/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${address}?colorProductCode=XX101&color_name=navy&fit=Classic`))).toBe(address);
  });
  test('reads colors, sizes, stock and price from one request, and keeps Tall as a length', async () => {
    const net = fakeNet({ [address]: page });
    const p = adapter.parse(await adapter.read!(net, address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'jcrew', title: 'Sample Tee', brand: 'J.Crew', category: 'tshirt', composition: '100% cotton', hemType: 'straight' });
    expect(p.variants.map((v) => [v.colour, v.size, v.length, v.availability, v.price, v.colourCode])).toEqual([
      ['White', 'M', undefined, 'in_stock', 36.5, 'WT0002'], ['White', 'L', undefined, 'out_of_stock', 36.5, 'WT0002'],
      ['White', 'M', 'Tall', 'in_stock', 36.5, 'WT0002'], ['Deep Navy', 'M', undefined, 'in_stock', 36.5, 'NA6445'],
    ]);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
    expect(p.notes.some((n) => /size chart/i.test(n))).toBe(true);
    expect(net.calls).toHaveLength(1);
  });
  test('claims nothing from a page without product data', () => {
    const p = adapter.parse([{ url: address, text: empty, kind: 'page' }], address, at);
    expect(p.title).toBe('');
    expect(p.variants).toEqual([]);
  });
  test('discover reads one listing and keeps men\'s tees only, once each', async () => {
    const net = fakeNet({ [`${b}/plp/mens/categories/clothing/tshirts-and-polos`]: listing });
    const found = await adapter.discover!(net, parseRequest('tee'));
    expect(found.map((c) => c.url)).toEqual([address, `${b}/p/mens/categories/clothing/tshirts-and-polos/t-shirts/sample-pocket-tee/XX303`]);
    expect(net.calls).toHaveLength(1);
  });
});
