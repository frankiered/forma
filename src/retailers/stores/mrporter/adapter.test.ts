import { describe, expect, test } from 'vitest';
import adapter from './adapter';
import { bare, page } from './fixture';

const url = 'https://www.mrporter.com/en-us/mens/product/alphamaker/clothing/t-shirts/navy-crew-t-shirt/9990001';
const at = '2026-01-02T00:00:00.000Z';
const read = (text: string) => adapter.parse([{ url, text, kind: 'page' }], url, at);

describe('MR PORTER', () => {
  test('matches its own hosts only and drops the query', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://mrporter.com.evil.example/x'))).toBe(false);
    expect(adapter.canonical(new URL(`${url}?utm_source=a`))).toBe(url.replace(/\/$/, ''));
  });
  test('is a page reader only', () => {
    expect(adapter.read).toBeUndefined();
  });
  test('keeps the maker apart from the shop and the shop number apart from the style code', () => {
    const p = read(page);
    expect(p).toMatchObject({ retailer: 'mrporter', brand: 'Alphamaker', title: 'Navy Crew T-shirt', composition: '100% cotton' });
    expect(p.styleCode).toBe('AM-TEE-01');
    expect(p.reference).not.toBe('55501234');
    expect(p.styleCode).not.toBe('55501234');
  });
  test('reads sizes with stock and garment measurements, and never the model', () => {
    const p = read(page);
    expect(p.variants.map((v) => [v.size, v.availability, v.price])).toEqual([['S', 'in_stock', 95], ['M', 'out_of_stock', 95]]);
    expect(p.measurements.find((m) => m.size === 'M' && m.field === 'chest')).toMatchObject({ cm: 53 });
    expect(p.measurements.some((m) => m.cm === 187)).toBe(false);
  });
  test('a page without product data claims nothing', () => {
    const p = read(bare);
    expect(p.retailer).toBe('');
    expect(p.variants).toEqual([]);
    expect(p.styleCode).toBeUndefined();
  });
});
