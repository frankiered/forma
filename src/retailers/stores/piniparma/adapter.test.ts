import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { parseRequest } from '@/server/search/query';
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
  test('discover reads one collection file and offers only tee links', async () => {
    const net = fakeNet({ [`${b}/collections/t-shirts/products.json?limit=30`]: collectionFile });
    const found = await adapter.discover!(net, parseRequest('navy t-shirt'));
    expect(found.map((c) => c.url)).toEqual([`${b}/products/sample-jersey-t-shirt-made-in-italy`, `${b}/products/sample-knit-tee-made-in-italy`]);
    expect(net.calls).toHaveLength(1);
  });
});
