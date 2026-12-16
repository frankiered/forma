import { describe, expect, it } from 'vitest';
import ralphlauren from './adapter';
import { URL_RL, noData, page } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html = page) => ralphlauren.parse([{ url: URL_RL, text: html, kind: 'page' }], URL_RL, at);

describe('ralphlauren', () => {
  it('owns its host and drops tracking from the address', () => {
    expect(ralphlauren.matches(new URL(URL_RL))).toBe(true);
    expect(ralphlauren.matches(new URL('https://ralphlauren.com.evil.example/x.html'))).toBe(false);
    expect(ralphlauren.canonical(new URL(`${URL_RL}?utm_source=x`))).toBe(URL_RL);
  });
  it('has no request path of its own, because the shop refuses automated reading', () => {
    expect(ralphlauren.read).toBeUndefined();
    expect(ralphlauren.discover).toBeUndefined();
  });
  it('reads identity, variants and stock from the standard product data of the open page', () => {
    const p = parse();
    expect(p.brand).toBe('Polo Ralph Lauren');
    expect(p.category).toBe('tshirt');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.currency, v.availability])).toEqual([['Navy', 'S', 59.5, 'USD', 'in_stock'], ['Navy', 'M', 59.5, 'USD', 'out_of_stock']]);
    expect(p.composition).toBe('100% cotton');
  });
  it('keeps the fit name as fit text and invents no measurements from it', () => {
    const p = parse();
    expect(p.fitText).toBe('Custom Slim Fit');
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
  it('claims nothing from a page without product data', () => {
    const p = parse(noData);
    expect(p.variants).toEqual([]);
    expect(p.fitText).toBe('');
  });
});
