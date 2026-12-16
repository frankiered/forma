import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import { parseRequest } from '@/server/search/query';
import nn07 from './adapter';
import { URL_NN, page, sitemap } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html = page()) => nn07.parse([{ url: URL_NN, text: html, kind: 'page' }], URL_NN, at);

describe('nn07', () => {
  it('owns its host and keeps the US storefront path', () => {
    expect(nn07.matches(new URL(URL_NN))).toBe(true);
    expect(nn07.matches(new URL('https://nn07.com.evil.example/en/us/x'))).toBe(false);
    expect(nn07.canonical(new URL(`${URL_NN}?utm_source=x#top`))).toBe(URL_NN);
    expect(nn07.canonical(new URL('https://www.nn07.com/en/eu/test-tee-9999-black'))).toBe(URL_NN);
  });
  it('reads identity, variants, price currency and stock from the schema.org data', () => {
    const p = parse();
    expect(p.brand).toBe('NN.07');
    expect(p.title).toBe('Test Tee 9999');
    expect(p.category).toBe('tshirt');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.currency, v.availability])).toEqual([
      ['Black', 'S', 110, 'USD', 'in_stock'], ['Black', 'M', 110, 'USD', 'out_of_stock'], ['Black', 'L', 110, 'USD', 'in_stock'],
    ]);
  });
  it('keeps only the color on this page, each with the address of this page', () => {
    const p = parse();
    expect(p.variants).toHaveLength(3);
    expect(p.variants.every((v) => v.colour === 'Black' && v.url === URL_NN)).toBe(true);
  });
  it('takes composition and the fit name from the product details', () => {
    const p = parse();
    expect(p.composition).toBe('50% Cotton, 50% TENCEL™ Modal');
    expect(p.fitText).toMatch(/^Regular fit/);
  });
  it('reads the garment measurements of this product, taking the centimeter figure and not doubling', () => {
    const p = parse();
    const chest = p.measurements.find((m) => m.size === 'M' && m.field === 'chest');
    expect(chest?.cm).toBe(52);
    expect(chest?.reliability).toBe('retailer_product');
    expect(p.measurements.find((m) => m.size === 'L' && m.field === 'backLength')?.cm).toBe(71);
    expect(p.measurements.some((m) => m.cm < 20)).toBe(false);
  });
  it('ignores a chart that belongs to another product on the page', () => {
    const p = parse(page(true));
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/another product|not belong/i);
  });
  it('gives no measurements when the page state is missing', () => {
    expect(parse('<html></html>').measurements).toEqual([]);
  });
  it('lists tee addresses from the sitemap in one request and skips other garments', async () => {
    const urls: string[] = [];
    const text = sitemap.replace('</urlset>', '<url><loc>https://www.nn07.com/en/us/theo-1420-chino-khaki</loc></url></urlset>');
    const net: Net = { get: async (url) => { urls.push(url); return { url, status: 200, contentType: 'application/xml', text, bytes: new Uint8Array(), fetchedAt: at }; } };
    expect(await nn07.discover!(net, parseRequest('nn07 tee'))).toEqual([{ url: URL_NN, title: 'Test Tee 9999 Black' }]);
    expect(urls).toHaveLength(1);
  });
});
