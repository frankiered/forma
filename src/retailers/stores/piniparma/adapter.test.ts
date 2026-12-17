import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { collectionFile, page, productFile, untitledColour, withEan } from './fixture';

const b = 'https://www.piniparma.com';
const url = `${b}/products/sample-jersey-t-shirt-made-in-italy`;
const at = '2026-01-02T00:00:00.000Z';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (address: string) => {
      calls.push(address);
      if (pages[address] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url: address, status: 200, contentType: 'text/html', text: pages[address]!, bytes: new TextEncoder().encode(pages[address]!), fetchedAt: at };
    },
  };
};
const read = async (file: string) => adapter.parse(await adapter.read!(fakeNet({ [`${url}.js`]: file, [url]: page }), url, {}), url, at);

describe('Pini Parma', () => {
  test('matches its own hosts only and keeps one address per product', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://piniparma.com.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${url}?variant=1&utm_source=x`))).toBe(url);
  });
  test('reads the product file: title, price, composition and fit words', async () => {
    const p = await read(productFile);
    expect(p).toMatchObject({ title: 'Navy jersey t-shirt - Made in Italy', brand: 'Pini Parma', category: 'tshirt', currency: 'EUR', country: 'FR', composition: '50% cotton, 50% modal' });
    expect(p.variants[0]).toMatchObject({ price: 69 });
  });
  test('the size is the international letter size, and the shop numbers stay in the note', async () => {
    const p = await read(productFile);
    expect(p.variants.map((v) => v.size)).toEqual(['XS', 'S', 'M', 'XXL']);
    expect(p.variants[1]!.note).toContain('44-46 (IT-EU)');
    expect(p.variants.map((v) => v.availability)).toEqual(['in_stock', 'out_of_stock', 'in_stock', 'in_stock']);
  });
  test('the color comes from the title only when the title starts with a color', async () => {
    expect((await read(productFile)).variants.every((v) => v.colour === 'Navy')).toBe(true);
    expect((await read(untitledColour)).variants.every((v) => v.colour === '')).toBe(true);
  });
  test('a barcode that is only the tail of the variant number is not a GTIN', async () => {
    expect((await read(productFile)).variants.some((v) => v.gtin)).toBe(false);
    expect((await read(withEan)).variants[0]!.gtin).toBe('8001234567897');
  });
  test('prices carry the currency the shop says it is showing, not an assumed one', async () => {
    const p = await read(productFile);
    expect(p.currency).toBe('EUR');
    expect(p.variants.every((v) => v.currency === 'EUR')).toBe(true);
  });
  test('without the page the currency is unknown, so no price is claimed', () => {
    const p = adapter.parse([{ url, text: productFile, kind: 'data' }], url, at);
    expect(p.variants.every((v) => v.price === null && v.currency === '')).toBe(true);
  });
  test('the size chart panel is empty in the page, so no measurements are claimed', async () => {
    const p = await read(productFile);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
  test('the colour words of the shop include dusty and mint shades', async () => {
    const p = adapter.parse([{ url, text: untitledColour.replace('Jersey t-shirt', 'Dusty blue t-shirt'), kind: 'data' }], url, at);
    expect(p.variants[0]!.colour).toBe('Dusty Blue');
  });
  const listNet = (text: string, calls: string[] = []): Net => ({ get: async (address) => { calls.push(address); return { url: address, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at }; } });
  test('lists tees in euros with the letter size, stock and the color from the title', async () => {
    const calls: string[] = [];
    const pieces = await adapter.lists!.read(listNet(collectionFile, calls), 'tshirt');
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ url, brand: 'Pini Parma', category: 'tshirt', currency: 'EUR', composition: '50% cotton, 50% modal', imageUrl: 'https://cdn.example/pp.jpg' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'Navy', size: 'XS', price: 69, availability: 'in_stock' }, { colour: 'Navy', size: 'S', price: 69, availability: 'out_of_stock' }]);
    expect(calls).toEqual([`${b}/collections/t-shirts/products.json?limit=150`]);
  });
  test('numbered sizes are the US ones that the shop gives, and a shirt keeps its collar size', async () => {
    const sizesOf = async (garment: 'trousers' | 'jacket' | 'shirt') => (await adapter.lists!.read(listNet(collectionFile), garment)).flatMap((p) => p.variants.map((v) => v.size));
    expect(await sizesOf('trousers')).toEqual(['US 30', 'US 32']);
    expect(await sizesOf('jacket')).toEqual(['US 40']);
    expect(await sizesOf('shirt')).toEqual(['39']);
    const p = await read(productFile.replaceAll('XS / 42 (IT-EU)/ 32 (US-UK)', '46 (IT) / 40(FR) / 30(UK-US)'));
    expect(p.variants[0]).toMatchObject({ size: 'US 30', note: 'Shop size: 46 (IT) / 40(FR) / 30(UK-US)' });
  });
  test('an unexpected page is no list', async () => {
    await expect(adapter.lists!.read(listNet('{"message":"moved"}'), 'tshirt')).rejects.toThrow(/could not be understood/);
  });
});
