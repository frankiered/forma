import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { file, page } from './fixture';

const at = '2026-01-02T00:00:00.000Z';
const address = 'https://www.everlane.com/products/sample-organic-crew-chalk';
const net = (pages: Record<string, string>): Net => ({
  get: async (url) => {
    if (!(url in pages)) throw new FetchProblem('not_found', 'No page');
    return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: new Uint8Array(), fetchedAt: at };
  },
});

describe('Everlane', () => {
  test('matches its own host and drops tracking', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://everlane.evil.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${address}?utm_source=x&variant=102`))).toBe(address);
  });
  test('reads the colour from the title, sizes, stock and price', async () => {
    const p = adapter.parse(await adapter.read!(net({ [`${address}.js`]: file, [address]: page }), address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'everlane', brand: 'Everlane', composition: '100% OCS-certified organic cotton', hemType: 'straight' });
    expect(p.variants.map((v) => [v.colour, v.size, v.availability, v.price])).toEqual([['Chalk', 'S', 'in_stock', 34], ['Chalk', 'M', 'out_of_stock', 34], ['Chalk', 'L', 'in_stock', 34]]);
    expect(p.variants.every((v) => v.gtin === undefined)).toBe(true);
  });
  test('keeps the body chart as body ranges and the garment chart as measurements', async () => {
    const p = adapter.parse(await adapter.read!(net({ [`${address}.js`]: file, [address]: page }), address, {}), address, at);
    expect(p.bodyRanges.some((b) => b.size === 'M' && b.measure === 'chest')).toBe(true);
    expect(p.bodyRanges.find((b) => b.size === 'M' && b.measure === 'chest')).toMatchObject({ minCm: 96.52, maxCm: 101.6 });
    const chest = p.measurements.find((m) => m.size === 'M' && m.field === 'chest');
    expect(chest).toMatchObject({ originalValue: 41, originalUnit: 'in', cm: 52.07 });
    expect(p.measurements.some((m) => m.size === 'M' && (m.originalValue === 38 || m.originalValue === 40))).toBe(false);
    expect(p.category).toBe('tshirt');
  });
});
