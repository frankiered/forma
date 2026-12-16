import { describe, expect, it } from 'vitest';
import alo from './adapter';
import { URL_ALO, dataFile, page } from './fixture';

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
    expect(p.variants[0]!.gtin).toBe('000000000001');
    expect(p.variants[2]!.gtin).toBeUndefined();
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
});
