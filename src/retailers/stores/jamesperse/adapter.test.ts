import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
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
  it('reads 00, which the chart leaves out, as XXS', () => {
    const p = jamesperse.parse([{ url: URL_JP, text: dataFile.replace('"option1":"0"', '"option1":"00"'), kind: 'data' }, { url: URL_JP, text: page, kind: 'page' }], URL_JP, at);
    expect(p.variants[0]).toMatchObject({ size: 'XXS', note: 'Shop size 00' });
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
  const netOf = (text: string, urls: string[] = []): Net => ({ get: async (url) => { urls.push(url); return { url, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at }; } });
  it('lists men\'s tees with price, color, letter size and stock, and leaves out polos and women\'s clothes', async () => {
    const urls: string[] = [];
    const pieces = await jamesperse.lists!.read(netOf(collection, urls), 'tshirt');
    expect(pieces.map((p) => p.title)).toEqual(['Test Jersey Tee - White', 'Test Jersey Crew - Flannel']);
    expect(pieces[0]).toMatchObject({ url: URL_JP, brand: 'James Perse', category: 'tshirt', currency: 'USD', composition: '100% cotton', imageUrl: 'https://cdn.example/jp.jpg' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'White', size: 'XXS', price: 165, availability: 'in_stock' }, { colour: 'White', size: 'S', price: 165, availability: 'out_of_stock' }]);
    expect(urls).toHaveLength(2);
  });
  it('does not take a color called Flannel for a shirt, nor a set of two garments for one', async () => {
    expect(await jamesperse.lists!.read(netOf(collection), 'shirt')).toEqual([]);
    expect((await jamesperse.lists!.read(netOf(collection), 'knitwear')).map((p) => p.title)).toEqual(['Test Crew - Flannel']);
  });
  it('says when a page is no list', async () => {
    await expect(jamesperse.lists!.read(netOf('{"message":"moved"}'), 'tshirt')).rejects.toThrow(/could not be understood/);
  });
});
