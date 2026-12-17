import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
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
  it('sends every storefront to the US one, because the plain address answers in pounds', () => {
    for (const host of ['www.orlebarbrown.com', 'orlebarbrown.com', 'orlebarbrown.com/en-eu']) expect(orlebarbrown.canonical(new URL(`https://${host}/products/ob-test-white-t-shirts-000001`))).toBe(URL_OB);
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
  const netOf = (text: string, urls: string[] = []): Net => ({ get: async (url) => { urls.push(url); return { url, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at }; } });
  it('lists tees from the US storefront, and knows the garment by the type rather than the model name', async () => {
    const urls: string[] = [];
    const pieces = await orlebarbrown.lists!.read(netOf(collection, urls), 'tshirt');
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ url: URL_OB, title: 'Ob-Test', brand: 'Orlebar Brown', category: 'tshirt', currency: 'USD', composition: '100% cotton', imageUrl: 'https://cdn.example/ob.jpg' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'Mid Grey', size: 'S', price: 145, availability: 'in_stock' }, { colour: 'Mid Grey', size: 'M', price: 145, availability: 'out_of_stock' }]);
    expect(urls).toEqual(['https://orlebarbrown.com/en-us/collections/t-shirts/products.json?limit=150']);
    expect((await orlebarbrown.lists!.read(netOf(collection), 'jacket')).map((p) => p.title)).toEqual(['Testford']);
    expect((await orlebarbrown.lists!.read(netOf(collection), 'shirt')).map((p) => p.title)).toEqual(['Testley']);
  });
  it('gives no onesie as knitwear, and says when a page is no list', async () => {
    expect(await orlebarbrown.lists!.read(netOf(collection), 'knitwear')).toEqual([]);
    await expect(orlebarbrown.lists!.read(netOf('{"message":"moved"}'), 'tshirt')).rejects.toThrow(/could not be understood/);
  });
});
