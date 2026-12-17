import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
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
  const listOf = (name: string) => `https://www.vince.com/${name}/`;
  test('lists tees with the sale price, the color in the picture and no invented stock, and leaves out other garments', async () => {
    const net = fakeNet({ [listOf('men-t-shirts-polos')]: listing, [listOf('men-tees-hoodies-sale')]: listing });
    const pieces = await adapter.lists!.read(net, 'tshirt');
    expect(pieces.map((p) => p.title)).toEqual(['Test Crew Neck T-Shirt', 'Test Wool & Silk T-Shirt']);
    expect(pieces[0]).toMatchObject({ url: 'https://www.vince.com/product/test-item-M00000001ATESTWHITE.html', brand: 'Vince', category: 'tshirt', currency: 'USD', imageUrl: 'https://cdn.media.amplience.net/i/vince/M00000001ATESTWHITE_100WHT_001/Test-100WHT/?w=500&h=696' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'Test White', size: '', price: 98, availability: 'unknown' }]);
    expect(pieces[1]!.variants).toEqual([{ colour: 'Coastal Blue', size: '', price: 117.6, availability: 'unknown' }]);
    expect(pieces.every((p) => adapter.canonical(new URL(p.url)) === p.url)).toBe(true);
    expect(net.calls).toHaveLength(2);
  });
  test('takes suits and the jeans of another maker, whose style numbers begin otherwise, and files a workshirt with the shirts', async () => {
    const net = fakeNet({ [listOf('men-suiting')]: listing, [listOf('men-denim-sale')]: listing, [listOf('men-shirts')]: listing });
    // The two lists before the suits are gone here, and the suits were still read.
    expect((await adapter.lists!.read(net, 'jacket')).map((p) => p.title)).toEqual(['Test Wool Sport Coat']);
    expect((await adapter.lists!.read(net, 'jeans')).map((p) => p.brand)).toEqual(['Citizens of Humanity']);
    expect((await adapter.lists!.read(net, 'shirt')).map((p) => p.title)).toEqual(['Test Cotton Workshirt']);
  });
  test('gives nothing for an unexpected page, and asks nothing more after a refusal', async () => {
    expect(await adapter.lists!.read(fakeNet({ [listOf('men-denim-sale')]: productPage }), 'jeans')).toEqual([]);
    const calls: string[] = [];
    const net: Net = { get: async (url) => { calls.push(url); throw new FetchProblem('blocked', 'No'); } };
    await expect(adapter.lists!.read(net, 'jacket')).rejects.toThrow('No');
    expect(calls).toHaveLength(1);
  });
});
