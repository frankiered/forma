import { describe, expect, test } from 'vitest';
import adapter from './adapter';
import { page } from './fixture';

const u = 'https://www.loropiana.com/en/p/test-linen-crew-neck';
const at = '2026-01-02T00:00:00.000Z';
const parse = (html: string) => adapter.parse([{ url: u, text: html, kind: 'page' }], u, at);

describe('loropiana', () => {
  test('matches its own hosts only, and has no way to fetch', () => {
    expect(adapter.matches(new URL(u))).toBe(true);
    expect(adapter.matches(new URL('https://www.loropiana.com.example.test/x'))).toBe(false);
    expect(adapter.read).toBeUndefined();
  });
  test('reads the page the person has open from schema.org data', () => {
    const p = parse(page());
    expect(p).toMatchObject({ retailer: 'loropiana', brand: 'Loro Piana', currency: 'USD', composition: '100% linen', category: 'tshirt' });
    expect(p.variants.map((v) => v.size)).toEqual(['46', '48', '50']);
    expect(p.variants.every((v) => v.colour === 'Sand' && v.price === 650)).toBe(true);
  });
  test('keeps the shop sizes exactly and does not claim stock by size', () => {
    const p = parse(page());
    expect(p.variants.every((v) => v.availability === 'unknown')).toBe(true);
    expect(p.styleCode).toBeUndefined();
    expect(p.measurements).toEqual([]);
  });
  test('price on request is no price, not zero', () => {
    const p = parse(page(''));
    expect(p.variants.length).toBe(3);
    expect(p.variants.every((v) => v.price === null)).toBe(true);
  });
  test('an empty page gives an empty product', () => {
    const p = parse('<html><body></body></html>');
    expect(p.title).toBe('');
    expect(p.variants).toEqual([]);
  });
});
