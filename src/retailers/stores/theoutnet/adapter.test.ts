import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import type { ShoppingQuery } from '@/server/search/query';
import outnet from './adapter';
import { URL_OUTNET, listing, page } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html: string) => outnet.parse([{ url: URL_OUTNET, text: html, kind: 'page' }], URL_OUTNET, at);

describe('theoutnet', () => {
  it('owns its host and drops tracking from the address', () => {
    expect(outnet.matches(new URL(URL_OUTNET))).toBe(true);
    expect(outnet.matches(new URL('https://theoutnet.com.evil.example/x'))).toBe(false);
    expect(outnet.canonical(new URL(`${URL_OUTNET}?Shirt+Size=M&utm_source=x`))).toBe(URL_OUTNET);
  });
  it('keeps brand apart from the store and reads the current price', () => {
    const p = parse(page());
    expect(p.retailer).toBe('theoutnet');
    expect(p.brand).toBe('Sample Brand');
    expect(p.country).toBe('US');
    expect(p.condition).toBe('new');
    expect(p.variants.every((v) => v.price === 98 && v.currency === 'USD')).toBe(true);
  });
  it('reads size, colour and stock from each offer address', () => {
    expect(parse(page()).variants.map((v) => [v.colour, v.size, v.availability])).toEqual([
      ['Off White', 'XL', 'out_of_stock'], ['Off White', 'M', 'in_stock'], ['Off White', 'S', 'in_stock'],
    ]);
  });
  it('leaves size empty when the address does not name one, and ignores model text', () => {
    const p = parse(page('Lot'));
    expect(p.variants.every((v) => v.size === '')).toBe(true);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
    expect(p.composition).toBe('');
  });
  it('lists only T-shirt links on its own host, once each', async () => {
    const net: Net = { get: async () => ({ url: '', status: 200, contentType: 'text/html', text: listing, bytes: new Uint8Array(), fetchedAt: at }) };
    const found = await outnet.discover!(net, { category: 'tshirt' } as ShoppingQuery);
    expect(found.map((c) => c.url)).toEqual([
      'https://www.theoutnet.com/en-us/products/sample-brand-logo-print-cotton-jersey-t-shirt',
      'https://www.theoutnet.com/en-us/products/third-brand-cotton-tee-black',
    ]);
  });
});
