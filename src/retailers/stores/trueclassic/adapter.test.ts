import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { collection, page, pack, single } from './fixture';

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
  const listNet = (text: string): Net => ({ get: async (url) => ({ url, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at }) });
  test('lists tees once for each address, with the color that the title starts with', async () => {
    const pieces = await adapter.lists!.read(listNet(collection), 'tshirt');
    expect(pieces.map((p) => p.url)).toEqual([`${b}/products/navy-sample-crew`, `${b}/products/sample-3-pack`]);
    expect(pieces[0]).toMatchObject({ brand: 'True Classic', category: 'tshirt', currency: 'USD', composition: '60% cotton, 40% polyester', imageUrl: 'https://cdn.shopify.com/s/files/l.jpg' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'Heather Navy', size: 'M', price: 29.99, availability: 'in_stock' }, { colour: 'Heather Navy', size: '2XL', price: 29.99, availability: 'out_of_stock' }]);
    expect(pieces[1]!.variants[0]!.colour).toBe('');
  });
  test('a comfort knit shirt is a shirt, and trousers keep waist and length apart', async () => {
    const one = async (garment: 'shirt' | 'trousers' | 'shorts') => (await adapter.lists!.read(listNet(collection), garment)).map((p) => [p.title, p.variants[0]!.colour, p.variants[0]!.size, p.variants[0]!.length]);
    expect(await one('shirt')).toEqual([['Black Short Sleeve Comfort Knit Shirt', 'Black', 'M', undefined]]);
    expect(await one('trousers')).toEqual([['Khaki Slim Chino Pants 2.0', 'Khaki', '32', '30L']]);
    expect(await one('shorts')).toEqual([['7" Tan 2-in-1 Training Shorts', 'Tan', 'M', undefined]]);
    expect(await adapter.lists!.read(listNet(collection), 'knitwear')).toEqual([]);
  });
  test('an unexpected page is no list', async () => {
    await expect(adapter.lists!.read(listNet('{"message":"moved"}'), 'tshirt')).rejects.toThrow(/could not be understood/);
  });
});
