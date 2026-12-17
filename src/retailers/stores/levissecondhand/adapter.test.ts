import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import levis from './adapter';
import { URL_LEVI, dataFile, jeans, page, shorts } from './fixture';

const at = '2026-12-17T00:00:00Z';
const net: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: url.includes('/collections/jeans/') && !url.includes('page=2') ? jeans : url.includes('/collections/shorts/') ? shorts : '{"products":[]}', bytes: new Uint8Array(), fetchedAt: at }) };

describe('levissecondhand', () => {
  it('owns only its own part of levi.com', () => {
    expect(levis.matches(new URL(URL_LEVI))).toBe(true);
    expect(levis.matches(new URL('https://www.levi.com/US/en_US/p/005010101'))).toBe(false);
    expect(levis.canonical(new URL(`${URL_LEVI}?variant=51`))).toBe(URL_LEVI);
  });
  it('lists men\'s jeans that came back, and leaves out women\'s, unclear and sold ones, and overalls', async () => {
    const pieces = await levis.lists!.read(net, 'jeans');
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ url: URL_LEVI, brand: "Levi's", category: 'jeans', condition: 'used', currency: 'USD', composition: '100% cotton' });
  });
  it('keeps one entry for each size, at its lowest price, with waist and inseam', async () => {
    const [p] = await levis.lists!.read(net, 'jeans');
    expect(p!.variants).toEqual([
      { colour: 'River Stone (Dark Wash)', size: '31', length: '30', price: 38, availability: 'in_stock' }, { colour: 'River Stone (Dark Wash)', size: '34', length: '32', price: 60, availability: 'in_stock' },
    ]);
  });
  it('names the states in words and keeps the stock number out', async () => {
    const [p] = await levis.lists!.read(net, 'jeans');
    expect(p!.text).toMatch(/^Condition: Lightly Worn, Aged & Distressed, Mint\. A straight leg/);
    expect(p!.text).not.toMatch(/999990001/);
  });
  it('reads the sizes of shorts, and does not take "Original" for a color', async () => {
    const [p] = await levis.lists!.read(net, 'shorts');
    expect(p!.variants).toMatchObject([{ size: '29', length: '9', colour: 'Blue' }, { size: '33', colour: 'Blue' }]);
  });
  it('reads one style from its own page, with the state of each size and no measurements of a single piece', () => {
    const p = levis.parse([{ url: URL_LEVI, text: dataFile, kind: 'data' }, { url: URL_LEVI, text: page, kind: 'page' }], URL_LEVI, at);
    expect(p).toMatchObject({ brand: "Levi's", category: 'jeans', condition: 'used', currency: 'USD', measurements: [] });
    expect(p.variants.map((v) => [v.size, v.length, v.price, v.availability, v.note])).toEqual([['31', '30', 38, 'in_stock', 'Condition: Aged & Distressed'], ['34', '32', 60, 'out_of_stock', 'Condition: Mint']]);
    expect(p.sold).toBeUndefined();
  });
});
