import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import { parseRequest } from '@/server/search/query';
import sunspel from './adapter';
import { URL_SUNSPEL, collection, dataFile, page } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html: string | null = page()) => sunspel.parse([{ url: URL_SUNSPEL, text: dataFile, kind: 'data' }, ...(html ? [{ url: URL_SUNSPEL, text: html, kind: 'page' as const }] : [])], URL_SUNSPEL, at);

describe('sunspel', () => {
  it('owns its hosts and sends every storefront to the US one', () => {
    expect(sunspel.matches(new URL(URL_SUNSPEL))).toBe(true);
    expect(sunspel.matches(new URL('https://sunspel.com.evil.example/products/x'))).toBe(false);
    expect(sunspel.canonical(new URL('https://www.sunspel.com/products/mens-test-crew-tee-white?variant=1&utm_source=x'))).toBe(URL_SUNSPEL);
  });
  it('reads identity, variants and stock, with the currency the page states', () => {
    const p = parse();
    expect(p.brand).toBe('Sunspel');
    expect(p.variants.every((v) => v.colour === 'White')).toBe(true);
    expect(p.variants.map((v) => [v.size, v.price, v.currency, v.availability])).toEqual([['XS', 98, 'USD', 'in_stock'], ['S', 98, 'USD', 'out_of_stock'], ['M', 98, 'USD', 'in_stock']]);
    expect(p.currency).toBe('USD');
  });
  it('does not call a pound price dollars', () => {
    expect(parse(page('GBP')).variants.every((v) => v.currency === 'GBP')).toBe(true);
  });
  it('names no currency when the page that states it was not read', () => {
    const p = parse(null);
    expect(p.variants.every((v) => v.currency === '')).toBe(true);
    expect(p.notes.join(' ')).toMatch(/currency/);
    expect(p.evidence.find((e) => e.field === 'price')).toBeUndefined();
  });
  it('takes garment measurements in centimeters, doubling nothing', () => {
    const p = parse();
    const chest = p.measurements.find((m) => m.size === 'S' && m.field === 'chest');
    expect(chest?.cm).toBe(45);
    expect(chest?.reliability).toBe('retailer_product');
    expect(p.measurements.find((m) => m.size === 'M' && m.field === 'backLength')?.cm).toBe(70.5);
  });
  it('keeps the body chart as ranges and never as garment measurements', () => {
    const p = parse();
    expect(p.bodyRanges.some((b) => b.size === 'S' && b.measure === 'chest')).toBe(true);
    expect(p.measurements.some((m) => m.cm === 89)).toBe(false);
  });
  it('refuses the garment chart when the page does not say which unit it uses', () => {
    expect(parse(page('USD', '')).measurements).toEqual([]);
  });
  it('lists men\'s T-shirt links from the collection file and nothing for other garments', async () => {
    const urls: string[] = [];
    const net: Net = { get: async (url) => { urls.push(url); return { url, status: 200, contentType: 'application/json', text: collection, bytes: new Uint8Array(), fetchedAt: at }; } };
    expect(await sunspel.discover!(net, parseRequest('sunspel tee'))).toEqual([{ url: 'https://us.sunspel.com/products/test-tee-white', title: "Men's Test Tee in White" }]);
    expect(urls).toHaveLength(1);
    expect(await sunspel.discover!(net, { ...parseRequest('sunspel jacket'), category: 'jacket' as never })).toEqual([]);
    expect(urls).toHaveLength(1);
  });
});
