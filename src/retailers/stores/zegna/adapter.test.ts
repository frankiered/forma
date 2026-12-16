import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import type { Net } from '@/server/net/problem';
import adapter from './adapter';
import { page, sitemap } from './fixture';

const z = 'https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.sand-test-cotton-t-shirt.11112222/';
const at = '2026-01-02T00:00:00.000Z';
const parse = (html: string) => adapter.parse([{ url: z, text: html, kind: 'page' }], z, at);

describe('Zegna', () => {
  test('matches its own hosts and keeps the product path only', () => {
    expect(adapter.matches(new URL(z))).toBe(true);
    expect(adapter.matches(new URL('https://zegna.com.example.test/x'))).toBe(false);
    expect(adapter.canonical(new URL(`${z}?utm_source=x#top`))).toBe(z);
  });
  test('reads title, brand, price and image from schema.org data', () => {
    const p = parse(page());
    expect(p).toMatchObject({ title: 'Sand Test Cotton T-shirt', brand: 'Zegna', currency: 'USD', reference: '11112222', composition: '100% cotton', category: 'tshirt' });
    expect(p.variants[0]).toMatchObject({ price: 210, currency: 'USD' });
    expect(p.imageUrl).toBe('https://img.example.test/sand-tee?wid=2250');
  });
  test('does not invent sizes, stock, style codes or garment measurements', () => {
    const p = parse(page());
    expect(p.variants.every((v) => v.size === '' && v.availability === 'unknown')).toBe(true);
    expect(p.styleCode).toBeUndefined();
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/sizes/i);
  });
  test('keeps Italian sizes as written and reads the centimeter body chart as a general chart', () => {
    const p = parse(page());
    const chest = p.bodyRanges.filter((b) => b.measure === 'chest');
    expect(chest).toEqual([expect.objectContaining({ size: '44', minCm: 84, maxCm: 89 }), expect.objectContaining({ size: '50', minCm: 97, maxCm: 102 })]);
    expect(p.bodyRanges.some((b) => b.size === 'M' || b.size === 'XS')).toBe(false);
  });
  test('no price means no price, not zero', () => {
    const p = parse(page(null));
    expect(p.variants.every((v) => v.price === null)).toBe(true);
  });
  test('discover lists product links from the one public listing for the US store', async () => {
    const calls: string[] = [];
    const net: Net = { get: async (url) => { calls.push(url); return { url, status: 200, contentType: 'text/xml', text: sitemap, bytes: new Uint8Array(), fetchedAt: at }; } };
    const found = await adapter.discover!(net, parseRequest('navy t-shirt'));
    expect(calls).toEqual(['https://www.zegna.com/us-en.sitemap-products.xml']);
    expect(found.map((c) => c.url)).toEqual(['https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.navy-test-cotton-t-shirt.11112223/']);
  });
});
