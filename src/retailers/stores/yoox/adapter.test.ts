import { describe, expect, it } from 'vitest';
import yoox from './adapter';
import { URL_YOOX, page } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html: string) => yoox.parse([{ url: URL_YOOX, text: html, kind: 'page' }], URL_YOOX, at);

describe('yoox', () => {
  it('owns its host and drops hash and query from the address', () => {
    expect(yoox.matches(new URL(URL_YOOX))).toBe(true);
    expect(yoox.matches(new URL('https://yoox.com.evil.example/us/1/item'))).toBe(false);
    expect(yoox.canonical(new URL(`${URL_YOOX}?utm_source=x#cod10=00000000XX&gtin=1`))).toBe(URL_YOOX);
  });
  it('is read only from the page the person has open', () => {
    expect(yoox.read).toBeUndefined();
  });
  it('reads brand, price and sizes from schema.org data and marks the goods new', () => {
    const p = parse(page());
    expect(p.retailer).toBe('yoox');
    expect(p.brand).toBe('Sample Label');
    expect(p.condition).toBe('new');
    expect(p.composition).toBe('100% Cotton');
    expect(p.variants.map((v) => [v.size, v.price, v.currency])).toEqual([['S', 24, 'USD'], ['M', 24, 'USD'], ['L', 24, 'USD']]);
    expect(p.variants.every((v) => v.availability === 'unknown')).toBe(true);
  });
  it('never fills in the store name as the brand', () => {
    expect(parse(page(null)).brand).toBe('');
  });
  it('invents no measurements', () => {
    const p = parse(page());
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
});
