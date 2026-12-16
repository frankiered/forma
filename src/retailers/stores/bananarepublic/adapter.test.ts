import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { empty, listing, page } from './fixture';

const b = 'https://bananarepublic.gap.com';
const at = '2026-01-02T00:00:00.000Z';
const address = `${b}/browse/product.do?pid=900001001`;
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

describe('Banana Republic', () => {
  test('matches only its own subdomain, never other gap.com shops', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://oldnavy.gap.com/browse/product.do?pid=1'))).toBe(false);
    expect(adapter.matches(new URL('https://www.gap.com/browse/product.do?pid=1'))).toBe(false);
    expect(adapter.matches(new URL('https://bananarepublic.gap.com.evil.example/browse/product.do?pid=1'))).toBe(false);
  });
  test('keeps only the product id in the address', () => {
    expect(adapter.canonical(new URL(`${address}&vid=1&pcid=13846&cid=3057768`))).toBe(address);
  });
  test('reads colors, sizes, stock and price of its own style from one request', async () => {
    const net = fakeNet({ [address]: page });
    const p = adapter.parse(await adapter.read!(net, address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'bananarepublic', title: 'Sample Soft T-Shirt', brand: 'Banana Republic', category: 'tshirt', composition: '100% cotton', hemType: 'straight' });
    expect(p.variants.map((v) => [v.colour, v.size, v.length, v.availability, v.price])).toEqual([
      ['Optic White', 'S', undefined, 'in_stock', 50], ['Optic White', 'M', undefined, 'out_of_stock', 50], ['Optic White', 'L', 'Tall', 'in_stock', 55], ['Navy Blue', 'S', undefined, 'in_stock', 50],
    ]);
    expect(p.variants[3]!.url).toBe(`${b}/browse/product.do?pid=900001011`);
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
  test('discover reads one listing and returns each style once', async () => {
    const net = fakeNet({ [`${b}/browse/men/t-shirts?cid=80117`]: listing });
    const found = await adapter.discover!(net, parseRequest('tee'));
    expect(found.map((c) => c.url)).toEqual([address, `${b}/browse/product.do?pid=900003002`]);
    expect(net.calls).toHaveLength(1);
  });
});
