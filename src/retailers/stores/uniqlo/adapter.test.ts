import { describe, expect, test } from 'vitest';
import { adapterFor, storeById } from '@/retailers';
import type { Net } from '@/server/net/problem';
import { uniqloPage, uniqloStock } from './fixture';

const url = 'https://www.uniqlo.com/us/en/products/E900001-000/09?colorDisplayCode=09&sizeDisplayCode=004';
const adapter = adapterFor(new URL(url));
const at = '2026-01-02T00:00:00.000Z';
const canonical = adapter.canonical(new URL(url));
const parse = (page: string, stock?: string) => adapter.parse([{ url: canonical, text: page, kind: 'page' }, ...(stock ? [{ url: canonical, text: stock, kind: 'data' as const }] : [])], canonical, at);
const net = (files: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return { calls, get: async (u: string) => { calls.push(u); return { url: u, status: 200, contentType: 'text/html', text: files[u] ?? '', bytes: new Uint8Array(), fetchedAt: at }; } };
};

describe('uniqlo', () => {
  test('matches its host only and gives one address per product', () => {
    expect(adapter.id).toBe('uniqlo');
    expect(adapterFor(new URL('https://www.uniqlo.com.evil.example/us/en/products/E1-000/00')).id).toBe('generic');
    expect(canonical).toBe('https://www.uniqlo.com/us/en/products/E900001-000');
  });
  test('reads the page, then the shop\'s own stock file for that product', async () => {
    const stockUrl = 'https://www.uniqlo.com/us/api/commerce/v5/en/products/E900001-000/price-groups/00/l2s?withPrices=true&withStocks=true&includePreviousPrice=false&httpFailure=true';
    const n = net({ [canonical]: uniqloPage(), [stockUrl]: uniqloStock() });
    const sources = await adapter.read!(n, canonical, {});
    expect(n.calls).toEqual([canonical, stockUrl]);
    expect(sources.map((s) => s.kind)).toEqual(['page', 'data']);
  });
  test('reads title, fabric, fit, colours, sizes, price and stock by size', () => {
    const p = parse(uniqloPage(), uniqloStock());
    expect(p).toMatchObject({ title: 'Demo Crew Neck T-Shirt', brand: 'Uniqlo', currency: 'USD', country: 'US', category: 'tshirt', composition: '100% Cotton' });
    expect(p.fitText).toMatch(/Regular/);
    expect(p.variants.find((v) => v.colour === 'Off White' && v.size === 'M')).toMatchObject({ availability: 'in_stock', price: 19.9 });
    expect(p.variants.find((v) => v.colour === 'Black' && v.size === 'M')).toMatchObject({ availability: 'out_of_stock', price: 24.9 });
    expect(new Set(p.variants.map((v) => v.size))).toEqual(new Set(['S', 'M', 'L']));
  });
  test('two colours with one name stay apart', () => {
    const names = new Set(parse(uniqloPage(), uniqloStock()).variants.map((v) => v.colour));
    expect(names).toContain('Gray 03');
    expect(names).toContain('Gray 07');
  });
  test('without the stock file stock is unknown and the list price is kept', () => {
    const p = parse(uniqloPage());
    expect(p.variants.every((v) => v.availability === 'unknown' && v.price === 19.9)).toBe(true);
  });
  test('an unrecognised stock status is unknown, not stock', () => {
    const p = parse(uniqloPage(), uniqloStock(() => 'LOW_SOMETHING'));
    expect(p.variants.every((v) => v.availability === 'unknown')).toBe(true);
  });
  test('no garment measurements are invented, and the note says why', () => {
    const p = parse(uniqloPage(), uniqloStock());
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/size chart/i);
  });
  test('a page without product state gives nothing', () => {
    const p = parse('<html><body><h1>Home</h1></body></html>');
    expect(p.title).toBe('');
    expect(p.variants).toEqual([]);
  });
  test('declares ordinary reading', () => expect(storeById('uniqlo')!.retrieval).toContain('http'));
});
