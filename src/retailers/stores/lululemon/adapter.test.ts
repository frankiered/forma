import { describe, expect, it } from 'vitest';
import { adapterFor, storeFor } from '@/retailers';
import { URL_LULU, page } from './fixture';

// The shop refuses automated requests, so it has no adapter of its own: the standard schema.org reader runs on the page the person has open.
describe('lululemon', () => {
  const adapter = adapterFor(new URL(URL_LULU));
  it('belongs to its own store, not to a lookalike host', () => {
    expect(storeFor(new URL(URL_LULU))?.id).toBe('lululemon');
    expect(storeFor(new URL('https://lululemon.com.evil.example/p/x'))).toBeUndefined();
    expect(adapter.id).toBe('lululemon');
    expect(adapter.read).toBeUndefined();
  });
  it('reads identity, price, sizes and stock from schema.org data under its own id', () => {
    const p = adapter.parse([{ url: URL_LULU, text: page, kind: 'page' }], URL_LULU, '2026-12-16T00:00:00Z');
    expect(p.retailer).toBe('lululemon');
    expect(p.title).toBe('Sample Training Tee');
    expect(p.brand).toBe('lululemon');
    expect(p.composition).toBe('88% Polyester, 12% Elastane');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.availability])).toEqual([['Black', 'S', 58, 'in_stock'], ['Black', 'M', 58, 'out_of_stock']]);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
});
