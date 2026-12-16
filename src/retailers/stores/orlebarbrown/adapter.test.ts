import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import { parseRequest } from '@/server/search/query';
import orlebarbrown from './adapter';
import { URL_OB, collection, dataFile, page } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html: string | null = page()) => orlebarbrown.parse([{ url: URL_OB, text: dataFile, kind: 'data' }, ...(html ? [{ url: URL_OB, text: html, kind: 'page' as const }] : [])], URL_OB, at);

describe('orlebarbrown', () => {
  it('owns its host and drops tracking and variant from the address', () => {
    expect(orlebarbrown.matches(new URL(URL_OB))).toBe(true);
    expect(orlebarbrown.matches(new URL('https://orlebarbrown.com.evil.example/products/x'))).toBe(false);
    expect(orlebarbrown.canonical(new URL(`${URL_OB}?variant=21&utm_source=x`))).toBe(URL_OB);
  });
  it('reads variants, stock and a color named in the product file', () => {
    const p = parse();
    expect(p.brand).toBe('Orlebar Brown');
    expect(p.category).toBe('tshirt');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.currency, v.availability, v.gtin])).toEqual([
      ['Mid Grey', 'S', 95, 'USD', 'in_stock', '5000000000012'], ['Mid Grey', 'M', 95, 'USD', 'out_of_stock', '5000000000029'],
    ]);
    expect(p.fitText).toMatch(/Tailored fit/);
  });
  it('takes the currency from the page, not from the store', () => {
    expect(parse(page('GBP')).variants[0]!.currency).toBe('GBP');
    expect(parse(null).variants[0]!.currency).toBe('');
  });
  it('keeps the size guide as body ranges in centimeters and invents no garment measurements', () => {
    const p = parse();
    expect(p.measurements).toEqual([]);
    const chest = p.bodyRanges.find((b) => b.size === 'M' && b.measure === 'chest');
    expect(chest).toMatchObject({ minCm: 99, maxCm: 104 });
    expect(p.bodyRanges.some((b) => b.minCm === 39)).toBe(false);
  });
  it('lists T-shirt links from the collection file, one request', async () => {
    const urls: string[] = [];
    const net: Net = { get: async (url) => { urls.push(url); return { url, status: 200, contentType: 'application/json', text: collection, bytes: new Uint8Array(), fetchedAt: at }; } };
    expect(await orlebarbrown.discover!(net, parseRequest('orlebar brown tee'))).toEqual([{ url: 'https://www.orlebarbrown.com/products/ob-test-white-t-shirts-000001', title: 'Ob-Test' }]);
    expect(urls).toHaveLength(1);
  });
});
