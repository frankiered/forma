import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import type { Net } from '@/server/net/problem';
import adapter from './adapter';
import { listing, product, withoutPayload } from './fixture';

const url = 'https://www.ssense.com/en-us/men/product/testmaker/navy-crewneck-t-shirt/100200300';
const at = '2026-01-02T00:00:00.000Z';
const read = (text: string) => adapter.parse([{ url, text, kind: 'page' }], url, at);

describe('SSENSE', () => {
  test('matches its own hosts and keeps the product path only', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://ssense.com.evil.example/x'))).toBe(false);
    expect(adapter.canonical(new URL(`${url}?utm_source=a&size=M`))).toBe(url);
  });
  test('keeps the maker, the shop code and the maker colour apart', () => {
    const p = read(product);
    expect(p).toMatchObject({ retailer: 'ssense', title: 'Navy Crewneck T-shirt', brand: 'Testmaker', reference: '999001X00000', composition: '100% cotton', category: 'tshirt' });
    expect(p.styleCode).toBeUndefined();
    expect(p.variants.map((v) => v.colour)).toEqual(['Navy', 'Navy', 'Navy']);
  });
  test('reads stock and price by size, and the barcode only where the page gives one', () => {
    const p = read(product);
    expect(p.variants.map((v) => [v.size, v.availability, v.price])).toEqual([['S', 'in_stock', 120], ['M', 'out_of_stock', 120], ['L', 'in_stock', 120]]);
    expect(p.variants[0]!.gtin).toBe('0000000000017');
    expect(p.variants[1]!.gtin).toBeUndefined();
    expect(p.currency).toBe('USD');
  });
  test('reads garment measurements per size and ignores the model', () => {
    const p = read(product);
    expect(p.measurements.find((m) => m.size === 'M' && m.field === 'chest')).toMatchObject({ cm: 52, method: 'flat_retailer', reliability: 'retailer_product' });
    expect(p.measurements.find((m) => m.size === 'L' && m.field === 'sleeveLength')!.cm).toBe(23);
    expect(p.measurements.some((m) => m.cm === 90 || m.cm === 185)).toBe(false);
    expect(p.bodyRanges).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/model/i);
  });
  test('without the page payload it still gives title, price and no invented sizes', () => {
    const p = read(withoutPayload);
    expect(p.title).toBe('Navy Crewneck T-shirt');
    expect(p.measurements).toEqual([]);
    expect(p.variants.every((v) => v.size === '')).toBe(true);
  });
  test('discover lists product links from the men\'s tee page, once each, from one request', async () => {
    const calls: string[] = [];
    const net: Net = { get: async (u) => { calls.push(u); return { url: u, status: 200, contentType: 'text/html', text: listing, bytes: new Uint8Array(), fetchedAt: at }; } };
    const found = await adapter.discover!(net, parseRequest('navy tee'));
    expect(calls).toHaveLength(1);
    expect(found.map((c) => c.url)).toEqual(['https://www.ssense.com/en-us/men/product/testmaker/navy-crewneck-t-shirt/100200300', 'https://www.ssense.com/en-us/men/product/othermaker/white-tee/100200301']);
    expect(found[0]!.title).toBe('testmaker navy crewneck t shirt');
  });
});
