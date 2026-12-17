import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import alo from './adapter';
import { URL_ALO, dataFile, page, shortSleeves } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (withPage = true) => alo.parse([{ url: URL_ALO, text: dataFile, kind: 'data' }, ...(withPage ? [{ url: URL_ALO, text: page, kind: 'page' as const }] : [])], URL_ALO, at);

describe('alo', () => {
  it('owns its host and drops tracking and variant from the address', () => {
    expect(alo.matches(new URL(URL_ALO))).toBe(true);
    expect(alo.matches(new URL('https://aloyoga.com.evil.example/products/x'))).toBe(false);
    expect(alo.canonical(new URL(`${URL_ALO}?variant=12&utm_source=x`))).toBe(URL_ALO);
  });
  it('reads identity, variants and stock from the product file', () => {
    const p = parse();
    expect(p.retailer).toBe('alo');
    expect(p.brand).toBe('Alo Yoga');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.availability])).toEqual([
      ['Black', 'S', 78, 'in_stock'], ['Black', 'M', 78, 'out_of_stock'], ['Black', 'L', 78, 'in_stock'],
    ]);
    expect(p.variants[0]!.gtin).toBe('000000000017');
    expect(p.variants[2]!.gtin).toBeUndefined();
  });
  it('takes a crewneck of the type for tops as a tee, as the list does', () => {
    const crew = JSON.stringify({ ...(JSON.parse(dataFile) as object), title: 'Sample Runner With Hood - Black' });
    expect([parse().category, alo.parse([{ url: URL_ALO, text: crew, kind: 'data' }], URL_ALO, at).category]).toEqual(['tshirt', 'knitwear']);
  });
  it('takes composition from the fabric field of the page, not from review text', () => {
    const p = parse();
    expect(p.composition).toBe('90% Polyester, 10% Elastane');
    expect(p.evidence.find((e) => e.field === 'composition')?.excerpt).toContain('90% Polyester');
    expect(parse(false).composition).toBe('');
  });
  it('invents no measurements when the size guide is not on the page', () => {
    const p = parse();
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
  it('lists men\'s pieces by garment, with the men\'s size of pieces for everyone, and nothing for women', async () => {
    const listed = (text: string): Net => ({ get: async (url) => ({ url, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at }) });
    const tees = await alo.lists!.read(listed(shortSleeves), 'tshirt');
    expect(tees.map((p) => [p.url, p.brand, p.currency, p.variants.map((v) => [v.colour, v.size, v.price, v.availability])])).toEqual([
      ['https://www.aloyoga.com/products/m1-sample-crewneck-black', 'Alo Yoga', 'USD', [['Black', 'S', 78, 'in_stock'], ['Black', 'M', 78, 'out_of_stock']]],
      ['https://www.aloyoga.com/products/m2-sample-crewneck-navy', 'Alo Yoga', 'USD', [['Navy', 'M', 68, 'in_stock']]],
    ]);
    expect((await alo.lists!.read(listed(shortSleeves), 'shirt')).map((p) => p.title)).toEqual(['Sample Button Down Shirt - White']);
    expect((await alo.lists!.read(listed(shortSleeves), 'knitwear')).map((p) => p.title)).toEqual(['Sample Runner With Hood - Black']);
    await expect(alo.lists!.read(listed('<html>Back soon</html>'), 'tshirt')).rejects.toThrow(/could not be understood/);
  });
});
