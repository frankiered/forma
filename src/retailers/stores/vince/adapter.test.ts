import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { parseRequest } from '@/server/search/query';
import { listing, productPage } from './fixture';

const u = 'https://www.vince.com/product/test-crew-neck-t-shirt-M00000001ATESTWHITE.html';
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

describe('Vince', () => {
  test('matches only its own hosts and drops the query', () => {
    expect(adapter.matches(new URL(u))).toBe(true);
    expect(adapter.matches(new URL('https://vince.com.evil.example/product/a-M1.html'))).toBe(false);
    expect(adapter.canonical(new URL(`${u}?dwvar_x=1&utm_source=y`))).toBe(u);
  });
  test('reads the product data: sizes, price, composition, no invented stock by size', async () => {
    const p = adapter.parse(await adapter.read!(fakeNet({ [u]: productPage }), u, {}), u, at);
    expect(p).toMatchObject({ title: 'Test Crew Neck T-Shirt', brand: 'Vince', category: 'tshirt', composition: '100% Cotton.' });
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.availability])).toEqual([
      ['Test White', 'S', 98, 'unknown'], ['Test White', 'M', 98, 'unknown'], ['Test White', 'L', 98, 'unknown'],
    ]);
  });
  test('the brand-wide guide becomes body ranges in inches, never garment measurements', async () => {
    const p = adapter.parse(await adapter.read!(fakeNet({ [u]: productPage }), u, {}), u, at);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toContainEqual(expect.objectContaining({ size: 'M', measure: 'chest', minCm: 101.6, maxCm: 106.68 }));
    expect(p.bodyRanges.some((b) => b.measure === 'waist')).toBe(true);
  });
  test('a page without the guide still imports', () => {
    const p = adapter.parse([{ url: u, text: productPage.replace(/<div class="flyout"[\s\S]*<\/div><\/div>/, ''), kind: 'page' }], u, at);
    expect(p.title).toBe('Test Crew Neck T-Shirt');
    expect(p.bodyRanges).toEqual([]);
  });
  test('a link that is not a product is refused before any request', async () => {
    const net = fakeNet({});
    await expect(adapter.read!(net, 'https://www.vince.com/men-t-shirts-polos/', {})).rejects.toThrow();
    expect(net.calls).toEqual([]);
  });
  test('discover takes T-shirt links from one listing page and nothing else', async () => {
    const net = fakeNet({ 'https://www.vince.com/men-t-shirts-polos/': listing });
    const found = await adapter.discover!(net, parseRequest('linen tee'));
    expect(found).toEqual([
      { url: 'https://www.vince.com/product/test-linen-tee-M00000003ATESTBLUE.html', title: 'Test Linen Tee' },
      { url: 'https://www.vince.com/product/test-crew-neck-t-shirt-M00000001ATESTWHITE.html', title: 'Test Crew Neck T-Shirt' },
    ]);
    expect(net.calls).toHaveLength(1);
  });
});
