import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { pageHtml, productJs } from './fixture';

const u = 'https://www.apc-us.com/products/test-t-shirt-cotst-h99999_zza';
const at = '2026-01-02T00:00:00.000Z';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (url: string) => {
      calls.push(url);
      if (pages[url] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url, status: 200, contentType: 'application/json', text: pages[url]!, bytes: new TextEncoder().encode(pages[url]!), fetchedAt: at };
    },
  };
};

describe('A.P.C.', () => {
  test('matches only its own hosts and drops query and locale noise', () => {
    expect(adapter.matches(new URL(u))).toBe(true);
    expect(adapter.matches(new URL('https://apc-us.com.evil.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${u}?variant=1&utm_source=x`))).toBe(u);
  });
  test('reads the product file: colour without its code, sizes, stock, price', async () => {
    const net = fakeNet({ [`${u}.js`]: productJs, [u]: pageHtml });
    const p = adapter.parse(await adapter.read!(net, u, {}), u, at);
    expect(p).toMatchObject({ title: 'Test T-shirt', brand: 'A.P.C.', category: 'tshirt', cut: 'standard', fitText: expect.stringContaining('Loose fit'), composition: '100% cotton' });
    expect(p.variants.map((v) => [v.colour, v.size, v.availability, v.price])).toEqual([
      ['Dark Navy', 'S', 'in_stock', 65], ['Dark Navy', 'M', 'out_of_stock', 65], ['Dark Navy', 'L', 'in_stock', 65],
    ]);
    expect(p.variants[0]).toMatchObject({ colourCode: 'ZZA' });
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
  test('a link that is not a product is refused before any request', async () => {
    const net = fakeNet({});
    await expect(adapter.read!(net, 'https://www.apc-us.com/collections/men', {})).rejects.toThrow();
    expect(net.calls).toEqual([]);
  });
});
