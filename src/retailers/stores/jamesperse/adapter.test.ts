import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import { parseRequest } from '@/server/search/query';
import jamesperse from './adapter';
import { URL_JP, collection, dataFile, page, womensPage } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html: string | null = page) => jamesperse.parse([{ url: URL_JP, text: dataFile, kind: 'data' }, ...(html ? [{ url: URL_JP, text: html, kind: 'page' as const }] : [])], URL_JP, at);

describe('jamesperse', () => {
  it('owns its host and drops tracking and variant from the address', () => {
    expect(jamesperse.matches(new URL(URL_JP))).toBe(true);
    expect(jamesperse.matches(new URL('https://jamesperse.com.evil.example/products/x'))).toBe(false);
    expect(jamesperse.canonical(new URL(`${URL_JP}?variant=31&utm_source=x`))).toBe(URL_JP);
  });
  it('reads variants and stock, and names the shop as the brand rather than the vendor "Men\'s"', () => {
    const p = parse();
    expect(p.brand).toBe('James Perse');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.currency, v.availability])).toEqual([
      ['White', 'XS', 165, 'USD', 'in_stock'], ['White', 'S', 165, 'USD', 'out_of_stock'], ['White', 'M', 165, 'USD', 'in_stock'],
    ]);
    expect(p.variants[0]!.note).toMatch(/size 0/);
    expect(p.variants[0]!.gtin).toBe('190000000015');
    expect(p.composition).toBe('100% cotton');
  });
  it('takes the currency from the page', () => {
    expect(parse(page.replaceAll('"USD"', '"CAD"')).variants[0]!.currency).toBe('CAD');
    expect(parse(null).variants[0]!.currency).toBe('');
  });
  it('keeps the chart as generic body figures, using the centimeter value, never as garment measurements', () => {
    const p = parse();
    expect(p.measurements).toEqual([]);
    const chest = p.bodyRanges.find((b) => b.size === 'S' && b.measure === 'chest');
    expect(chest?.minCm).toBeCloseTo(94, 1);
    expect(p.bodyRanges.some((b) => b.size === '0' || b.minCm === 37)).toBe(false);
  });
  it('does not use a women\'s chart for a men\'s product', () => {
    expect(parse(womensPage).bodyRanges).toEqual([]);
  });
  it('lists men\'s T-shirt links from the collection file, one request', async () => {
    const urls: string[] = [];
    const net: Net = { get: async (url) => { urls.push(url); return { url, status: 200, contentType: 'application/json', text: collection, bytes: new Uint8Array(), fetchedAt: at }; } };
    expect(await jamesperse.discover!(net, parseRequest('james perse tee'))).toEqual([{ url: URL_JP, title: 'Test Jersey Tee - White' }]);
    expect(urls).toHaveLength(1);
  });
});
