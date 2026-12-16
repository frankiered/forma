import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import type { Net } from '@/server/net/problem';
import adapter from './adapter';
import { conversionPage, listing, productJs, productPage } from './fixture';

const url = 'https://www.endclothing.com/products/testmaker-heavy-t-shirt-tm001-blk';
const at = '2026-01-02T00:00:00.000Z';
const net = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return { calls, get: async (u) => { calls.push(u); return { url: u, status: 200, contentType: 'text/html', text: pages[u] ?? '', bytes: new Uint8Array(), fetchedAt: at }; } };
};

describe('END. Clothing', () => {
  test('matches its host and keeps the maker apart from the shop', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://endclothing.com.evil.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL('https://www.endclothing.com/en-us/products/abc?variant=1'))).toBe('https://www.endclothing.com/products/abc');
  });
  test('reads variants, price in dollars, barcode and the maker as brand', () => {
    const p = adapter.parse([{ url, text: productJs, kind: 'data' }, { url, text: productPage, kind: 'page' }], url, at);
    expect(p).toMatchObject({ retailer: 'endclothing', brand: 'Testmaker', title: 'Testmaker Heavy T-Shirt', category: 'tshirt', composition: '100% cotton' });
    expect(p.styleCode).toBe('TM001-BLK');
    expect(p.variants.map((v) => [v.size, v.availability, v.price])).toEqual([['Small', 'in_stock', 59], ['Medium', 'out_of_stock', 59], ['Large', 'in_stock', 59]]);
    expect(p.variants[0]!.gtin).toBe('0000000000017');
  });
  test('reads the garment table and not the model height', () => {
    const p = adapter.parse([{ url, text: productJs, kind: 'data' }, { url, text: productPage, kind: 'page' }], url, at);
    expect(p.measurements.find((m) => m.size === 'Medium' && m.field === 'chest')).toMatchObject({ cm: 54 });
    expect(p.measurements.some((m) => m.cm === 185)).toBe(false);
  });
  test('takes the maker style code only when the page labels it, and does not read a size conversion as measurements', () => {
    const p = adapter.parse([{ url, text: productJs, kind: 'data' }, { url, text: conversionPage, kind: 'page' }], url, at);
    expect(p.styleCode).toBe('TM001-BLK');
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).not.toMatch(/inches or centimeters/);
    expect(p.notes.join(' ')).toMatch(/converts size labels/);
  });
  test('discover uses the public collection file once, tees only, by brand when asked', async () => {
    const n = net({ 'https://www.endclothing.com/en-us/collections/mens-t-shirts/products.json?limit=50': listing });
    const found = await adapter.discover!(n, parseRequest('tee'));
    expect(n.calls).toHaveLength(1);
    expect(found.map((c) => c.url)).toEqual([`${url}`, 'https://www.endclothing.com/products/other-tee-ot1']);
  });
});
