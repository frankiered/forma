import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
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
  const netOf = (text: string, urls: string[] = []): Net => ({ get: async (url) => { urls.push(url); return { url, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at }; } });
  it('lists tees from the US storefront with color, size and stock, also when the title has a special hyphen', async () => {
    const urls: string[] = [];
    const pieces = await sunspel.lists!.read(netOf(collection, urls), 'tshirt');
    expect(pieces.map((p) => p.url)).toEqual([URL_SUNSPEL, 'https://us.sunspel.com/products/mens-test-v-neck-black']);
    expect(pieces[0]).toMatchObject({ brand: 'Sunspel', category: 'tshirt', currency: 'USD', imageUrl: 'https://cdn.example/s.jpg' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'White', size: 'S', price: 98, availability: 'in_stock' }, { colour: 'White', size: 'M', price: 98, availability: 'out_of_stock' }]);
    expect(urls).toHaveLength(1);
  });
  it('reads a chino size as the waist and the inside leg, in the list and on the page', async () => {
    const [chino] = await sunspel.lists!.read(netOf(collection), 'trousers');
    expect(chino!.variants.map((v) => [v.size, v.length])).toEqual([['32', '34'], ['32', '32']]);
    const p = sunspel.parse([{ url: URL_SUNSPEL, text: dataFile.replace('"option1":"XS"', '"option1":"32/34"'), kind: 'data' }], URL_SUNSPEL, at);
    expect(p.variants[0]).toMatchObject({ size: '32', length: '34' });
  });
  it('files a knitted polo under polos, and says when a page is no list', async () => {
    expect((await sunspel.lists!.read(netOf(collection), 'polo')).map((p) => p.title)).toEqual(["Men's Test Knitted Polo Shirt in Navy"]);
    expect(await sunspel.lists!.read(netOf(collection), 'knitwear')).toEqual([]);
    await expect(sunspel.lists!.read(netOf('{"message":"moved"}'), 'tshirt')).rejects.toThrow(/could not be understood/);
  });
});
