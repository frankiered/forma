import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import inanyc from './adapter';
import { URL_INA, dataFile, men, page } from './fixture';

const at = '2026-12-17T00:00:00Z';
const net: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: url.includes('/collections/men/') ? men : '{"products":[]}', bytes: new Uint8Array(), fetchedAt: at }) };

describe('inanyc', () => {
  it('owns its host', () => {
    expect(inanyc.matches(new URL(URL_INA))).toBe(true);
    expect(inanyc.matches(new URL('https://inanyc.com.evil.example/products/x'))).toBe(false);
  });
  it('lists used jackets, coats and blazers, and leaves out suits, shoes and what is sold', async () => {
    const pieces = await inanyc.lists!.read(net, 'jacket');
    expect(pieces.map((p) => p.title)).toEqual(['Test Atelier Olive Jacket', "Men's Test Atelier Wool Coat", 'Test Atelier Grey Blazer']);
    expect(pieces[0]).toMatchObject({ url: URL_INA, brand: 'Test Atelier', condition: 'used', currency: 'USD', variants: [{ colour: 'Olive', size: 'L', price: 300, availability: 'in_stock' }] });
  });
  it('puts the rating in words, and leaves the shop\'s explanation of all ratings out', async () => {
    const pieces = await inanyc.lists!.read(net, 'jacket');
    expect(pieces[0]!.text).toMatch(/^Condition: Gently worn, excellent\b/);
    expect(pieces[1]!.text).toMatch(/^Condition: Minor flaws\b/);
    expect(pieces[2]!.text).not.toMatch(/Condition/);
    for (const p of pieces) expect(p.text).not.toMatch(/10102531/);
    for (const p of pieces) expect(p.text).not.toMatch(/Brand new|Worn and loved|SALES|location/);
  });
  it('finds the size in the words when the option has none', async () => {
    expect((await inanyc.lists!.read(net, 'jacket')).map((p) => p.variants[0]!.size)).toEqual(['L', 'M', 'M']);
  });
  it('leaves out a piece whose name does not say what it is', async () => {
    expect((await inanyc.lists!.read(net, 'knitwear')).map((p) => p.title)).toEqual(['Test Atelier Green Sweater']);
    expect((await inanyc.lists!.read(net, 'shirt')).map((p) => p.title)).toEqual(['Test Atelier Silk Size M Button Down']);
  });
  it('files a tee as a tee when only its text says so, and takes the color from the tags when the text has none', async () => {
    expect(await inanyc.lists!.read(net, 'tshirt')).toMatchObject([{ title: 'Test Atelier Cotton Shirt', variants: [{ colour: 'Green', size: 'L' }] }]);
  });
  it('reads one piece from its own page', () => {
    const p = inanyc.parse([{ url: URL_INA, text: dataFile, kind: 'data' }, { url: URL_INA, text: page, kind: 'page' }], URL_INA, at);
    expect(p).toMatchObject({ brand: 'Test Atelier', category: 'jacket', condition: 'used', variants: [{ size: 'L', colour: 'Olive', price: 300, currency: 'USD' }] });
  });
});
