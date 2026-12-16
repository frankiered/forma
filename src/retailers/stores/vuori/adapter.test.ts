import { describe, expect, it } from 'vitest';
import vuori from './adapter';
import { URL_VUORI, page } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html: string) => vuori.parse([{ url: URL_VUORI, text: html, kind: 'page' }], URL_VUORI, at);

describe('vuori', () => {
  it('owns its host and drops tracking from the address', () => {
    expect(vuori.matches(new URL(URL_VUORI))).toBe(true);
    expect(vuori.matches(new URL('https://vuoriclothing.com.evil.example/products/x'))).toBe(false);
    expect(vuori.canonical(new URL(`${URL_VUORI}?utm_source=x&objectId=3`))).toBe(URL_VUORI);
  });
  it('reads identity, price and stock by size from schema.org data', () => {
    const p = parse(page());
    expect(p.retailer).toBe('vuori');
    expect(p.title).toBe('Sample Tech Tee');
    expect(p.brand).toBe('Vuori');
    expect(p.composition).toBe('90% Polyester, 10% Elastane');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.availability])).toEqual([
      ['Black', 'S', 58, 'in_stock'], ['Black', 'M', 58, 'out_of_stock'], ['Black', 'L', 58, 'in_stock'],
    ]);
  });
  it('puts the chest chart in body ranges, never in garment measurements', () => {
    const p = parse(page());
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges.map((r) => [r.size, r.measure])).toEqual([['S', 'chest'], ['M', 'chest'], ['L', 'chest']]);
    const s = p.bodyRanges.find((r) => r.size === 'S')!;
    expect(s.minCm).toBeCloseTo(37 * 2.54, 0);
    expect(s.maxCm).toBeCloseTo(39 * 2.54, 0);
  });
  it('does not turn the "29 in body length" note into a measurement', () => {
    expect(parse(page()).measurements).toEqual([]);
  });
  it('says nothing about size when the chart is absent or broken', () => {
    expect(parse(page(null)).bodyRanges).toEqual([]);
    expect(parse(page({ rows: 'oops' })).bodyRanges).toEqual([]);
    expect(parse('<html></html>').variants).toEqual([]);
  });
});
