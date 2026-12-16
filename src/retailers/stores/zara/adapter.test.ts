import { describe, expect, test } from 'vitest';
import { adapterFor } from '@/retailers';
import { storeById } from '@/retailers';
import { zaraFixture, zaraGuide } from './fixture';

const url = 'https://www.zara.com/us/en/demo-knit-tee-p99.html?v1=3';
const adapter = adapterFor(new URL(url));
const parse = (html: string) => adapter.parse([{ url, text: html, kind: 'page' }], adapter.canonical(new URL(url)), '2026-01-02T00:00:00.000Z');
const chest = (p: ReturnType<typeof parse>, size: string) => p.measurements.find((m) => m.size === size && m.field === 'chest');

describe('zara', () => {
  test('is matched by host only and reads the open page, never a request', () => {
    expect(adapter.id).toBe('zara');
    expect(adapterFor(new URL('https://www.zara.com.evil.example/us/en/a-p1.html')).id).toBe('generic');
    expect(adapter.read).toBeUndefined();
    expect(storeById('zara')!.retrieval).toEqual(['page']);
  });
  test('reads title, price, per-size stock without a guide, and says the guide was not open', () => {
    const p = parse(zaraFixture());
    expect(p).toMatchObject({ title: 'DEMO KNIT TEE', currency: 'USD', url: 'https://www.zara.com/us/en/demo-knit-tee-p99.html' });
    expect(p.variants.find((v) => v.colour === 'Ecru' && v.size === 'M')).toMatchObject({ availability: 'out_of_stock', price: 29.9 });
    expect(p.variants.find((v) => v.colour === 'Black' && v.size === 'M')!.availability).toBe('in_stock');
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/size guide was not open/i);
  });
  test('reads the guide opened inside the same page, in the chosen unit', () => {
    const p = parse(zaraFixture(zaraGuide('cm')));
    expect(chest(p, 'M')).toMatchObject({ cm: 49, method: 'flat_retailer' });
    expect(p.notes.join(' ')).not.toMatch(/not open/i);
    expect(chest(parse(zaraFixture(zaraGuide('in'))), 'M')).toMatchObject({ originalUnit: 'in', originalValue: 19.3 });
  });
  test('a page with no product data gives no invented fields', () => {
    const p = parse('<html><body><h1>Oops</h1></body></html>');
    expect(p.variants).toEqual([]);
    expect(p.measurements).toEqual([]);
  });
});
