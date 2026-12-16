import { describe, expect, test } from 'vitest';
import { matchFilters } from '@/server/search/filters';
import { parseRequest } from '@/server/search/query';

const navyM = { colour: 'Dark Navy', size: 'M', price: 60, currency: 'USD', availability: 'in_stock' as const };
const base = { brand: 'Shop', title: 'Tee', composition: '100% cotton', hemType: 'straight' as const, variants: [navyM] };
const want = parseRequest('navy cotton tee under $80 straight hem size M in stock');

describe('checking a product against the request', () => {
  test('all known and true is confirmed', () => expect(matchFilters(base, want)).toEqual({ status: 'confirmed', unknown: [], failed: [] }));
  test('an unknown price is not a confirmed match', () => expect(matchFilters({ ...base, variants: [{ ...navyM, price: null }] }, want)).toMatchObject({ status: 'possible', unknown: ['price'] }));
  test('unknown stock and hem are listed separately', () => expect(matchFilters({ ...base, hemType: 'unknown', variants: [{ ...navyM, availability: 'unknown' }] }, want).unknown.sort()).toEqual(['hem', 'stock']));
  test.each([
    ['price', { variants: [{ ...navyM, price: 90 }] }], ['colour', { variants: [{ ...navyM, colour: 'White' }] }], ['stock', { variants: [{ ...navyM, availability: 'out_of_stock' as const }] }],
    ['hem', { hemType: 'curved' as const }], ['fabric', { composition: '100% wool' }],
  ])('a known mismatch on %s excludes it', (_n, over) => expect(matchFilters({ ...base, ...over }, want).status).toBe('excluded'));
  test('another currency is unknown, not converted', () => expect(matchFilters({ ...base, variants: [{ ...navyM, currency: 'EUR' }] }, want).unknown).toContain('price'));
  test('facts must hold for the same variant', () => expect(matchFilters({ ...base, variants: [{ ...navyM, availability: 'out_of_stock' as const }, { ...navyM, colour: 'White' }] }, want).status).toBe('excluded'));
});

describe('length options', () => {
  const size = (q: string, v: { size: string; length?: string }) => matchFilters({ ...base, variants: [{ ...navyM, ...v }] }, parseRequest(q)).status;
  test('M Short is not M', () => {
    expect(size('tee size M', { size: 'M', length: 'Short' })).toBe('excluded');
    expect(size('tee size M', { size: 'M Short' })).toBe('excluded');
    expect(size('tee size M short', { size: 'M', length: 'Short' })).toBe('confirmed');
    expect(size('tee size M short', { size: 'M Short' })).toBe('confirmed');
    expect(size('tee size M short', { size: 'M', length: 'Regular' })).toBe('excluded');
  });
  test('a regular length is what M means', () => expect(size('tee size M', { size: 'M', length: 'Regular' })).toBe('confirmed'));
  test('a length nobody stated is unknown', () => expect(size('tee size M short', { size: 'M' })).toBe('possible'));
  test('a size system that is not stated is unknown', () => {
    expect(size('IT 48 tee', { size: '48' })).toBe('possible');
    expect(size('IT 48 tee', { size: 'IT 48' })).toBe('confirmed');
    expect(size('IT 48 tee', { size: 'US 48' })).toBe('excluded');
  });
});

describe('condition and store', () => {
  test('a used piece does not answer a request for new', () => expect(matchFilters({ ...base, condition: 'used' }, want).failed).toEqual(['condition']));
  test('a request for used needs a used piece', () => {
    const used = parseRequest('used navy tee');
    expect(matchFilters({ ...base, condition: 'used' }, used).status).toBe('confirmed');
    expect(matchFilters({ ...base, condition: 'new' }, used).status).toBe('excluded');
    expect(matchFilters(base, used).unknown).toEqual(['condition']);
  });
  test('another kind of garment is never a match', () => {
    expect(matchFilters({ ...base, category: 'jeans' }, want).failed).toEqual(['garment']);
    expect(matchFilters({ ...base, category: 'tshirt' }, want).status).toBe('confirmed');
  });
  test('only the stores that were named', () => {
    const q = { ...parseRequest('navy tee'), stores: ['nordstrom'] };
    expect(matchFilters({ ...base, store: 'nordstrom' }, q).status).toBe('confirmed');
    expect(matchFilters({ ...base, store: 'saks' }, q).failed).toEqual(['store']);
    expect(matchFilters({ ...base, store: null }, q).failed).toEqual(['store']);
  });
});
