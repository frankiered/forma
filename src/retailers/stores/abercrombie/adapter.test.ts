import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { empty, listing, page } from './fixture';

const b = 'https://www.abercrombie.com';
const at = '2026-01-02T00:00:00.000Z';
const address = `${b}/shop/us/p/sample-heavy-tee-1001`;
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

describe('Abercrombie & Fitch', () => {
  test('matches its own host only and drops the query', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://abercrombie.com.evil.example/shop/us/p/a-1'))).toBe(false);
    expect(adapter.canonical(new URL(`${address}?seq=02&faceout=model`))).toBe(address);
  });
  test('reads every color of the style, sizes, lengths, stock and price from one request', async () => {
    const net = fakeNet({ [address]: page });
    const p = adapter.parse(await adapter.read!(net, address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'abercrombie', title: 'Sample Heavy Tee', brand: 'Abercrombie & Fitch', category: 'tshirt', hemType: 'straight' });
    expect(p.composition.toLowerCase()).toBe('100% cotton');
    expect(p.variants.map((v) => [v.colour, v.size, v.length, v.availability, v.price])).toEqual([
      ['White', 'M', 'Regular', 'in_stock', 35], ['White', 'M', 'Tall', 'out_of_stock', 35], ['White', 'L', 'Regular', 'in_stock', 40], ['Dark Navy', 'S', undefined, 'in_stock', 35],
    ]);
    expect(net.calls).toHaveLength(1);
  });
  test('the single garment measurement is for the base size only', async () => {
    const p = adapter.parse(await adapter.read!(fakeNet({ [address]: page }), address, {}), address, at);
    expect(p.measurements.map((m) => [m.size, m.field, m.originalValue, m.originalUnit])).toEqual([['M', 'frontLength', 28.25, 'in']]);
    expect(p.bodyRanges).toEqual([]);
    expect(p.notes.some((n) => /size chart/i.test(n))).toBe(true);
  });
  test('claims nothing from a page without product data', () => {
    const p = adapter.parse([{ url: address, text: empty, kind: 'page' }], address, at);
    expect(p.title).toBe('');
    expect(p.variants).toEqual([]);
  });
  test('discover reads one listing and returns each product once, on the US shop only', async () => {
    const net = fakeNet({ [`${b}/shop/us/mens-t-shirts-tops`]: listing });
    const found = await adapter.discover!(net, parseRequest('tee'));
    expect(found.map((c) => c.url)).toEqual([address, `${b}/shop/us/p/sample-pocket-tee-2002`]);
    expect(net.calls).toHaveLength(1);
  });
});
