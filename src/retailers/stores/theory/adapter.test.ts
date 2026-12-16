import { describe, expect, test } from 'vitest';
import adapter from './adapter';
import { productPage } from './fixture';

const u = 'https://www.theory.com/men/t-shirts-and-polos/test-crew-tee/I0000000_001.html';
const at = '2026-01-02T00:00:00.000Z';
const parse = (html: string) => adapter.parse([{ url: u, text: html, kind: 'page' }], u, at);

describe('Theory', () => {
  test('matches only its own hosts and drops query and variant', () => {
    expect(adapter.matches(new URL(u))).toBe(true);
    expect(adapter.matches(new URL('https://theory.com.evil.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${u}?variant=123&utm_source=x`))).toBe(u);
  });
  test('the shop refuses ordinary requests, so there is no read', () => expect(adapter.read).toBeUndefined());
  test('reads the open page from its schema.org data: sizes, stock, price', () => {
    const p = parse(productPage);
    expect(p).toMatchObject({ title: 'Test Crew Tee', brand: 'Theory', category: 'tshirt', retailer: 'theory' });
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.availability])).toEqual([
      ['Navy', 'S', 78, 'in_stock'], ['Navy', 'M', 78, 'out_of_stock'], ['Navy', 'L', 78, 'in_stock'],
    ]);
    expect(p.measurements).toEqual([]);
  });
  test('a page with no product data gives no title and no claims', () => {
    const p = parse('<html><body>Hello</body></html>');
    expect(p.title).toBe('');
    expect(p.variants).toEqual([]);
  });
});
