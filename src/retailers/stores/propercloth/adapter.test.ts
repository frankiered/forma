import { describe, expect, test } from 'vitest';
import adapter from './adapter';
import { page } from './fixture';

const url = 'https://www.propercloth.com/shop/shirts/dress-shirts/test-poplin-shirt';
const at = '2026-01-02T00:00:00.000Z';
const parse = (html: string) => adapter.parse([{ url, text: html, kind: 'page' }], url, at);

describe('Proper Cloth', () => {
  test('matches its own host, with or without www, drops tracking and has no request path', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://propercloth.com/shop'))).toBe(true);
    expect(adapter.matches(new URL('https://propercloth.example.com/shop'))).toBe(false);
    expect(adapter.canonical(new URL(`${url}?utm_source=a`))).toBe(url);
    expect(adapter.read).toBeUndefined();
  });
  test('treats the page as one made-to-order piece made by the shop itself', () => {
    const p = parse(page());
    expect(p).toMatchObject({ retailer: 'propercloth', title: 'Test Poplin Shirt', brand: 'Proper Cloth', composition: '100% cotton', condition: 'new' });
    expect(p.variants).toEqual([expect.objectContaining({ price: 120, currency: 'USD', size: '' })]);
    expect(p.notes.join(' ')).toMatch(/made to order/i);
    expect(p.measurements).toEqual([]);
  });
  test('takes finished measurements only when the page states them', () => {
    const m = parse(page('finished')).measurements;
    expect(m.find((x) => x.size === 'M' && x.field === 'chest')).toMatchObject({ originalValue: 22, originalUnit: 'in' });
    expect(parse(page('unstated')).measurements).toEqual([]);
  });
});
