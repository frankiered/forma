import { describe, expect, test } from 'vitest';
import { adapterFor, storeById } from '@/retailers';
import { therealrealFixture } from './fixture';

const url = 'https://www.therealreal.com/products/men/tops/t-shirts/demo-brand-demo-tee-abc12?utm_source=x';
const adapter = adapterFor(new URL(url));
const parse = (html: string) => adapter.parse([{ url, text: html, kind: 'page' }], adapter.canonical(new URL(url)), '2026-01-02T00:00:00.000Z');

describe('therealreal', () => {
  test('matches by host only, drops tracking, and never makes its own request', () => {
    expect(adapter.id).toBe('therealreal');
    expect(adapterFor(new URL('https://www.therealreal.com.evil.example/products/men/tops/t-shirts/demo-brand-demo-tee-abc12')).id).toBe('generic');
    expect(adapter.canonical(new URL(url))).toBe('https://www.therealreal.com/products/men/tops/t-shirts/demo-brand-demo-tee-abc12');
    expect(adapter.read).toBeUndefined();
    expect(storeById('therealreal')!.retrieval).toEqual(['page']);
  });
  test('reads one item with its size, condition, seller and seller measurements', () => {
    const p = parse(therealrealFixture());
    expect(p).toMatchObject({ title: 'Demo Brand Crew Tee', condition: 'used', seller: 'demo_shop', currency: 'USD' });
    expect(p.variants).toEqual([expect.objectContaining({ size: 'M', price: 31.5, availability: 'in_stock' })]);
    expect(p.measurements.find((m) => m.field === 'chest')).toMatchObject({ size: 'M', landmark: 'same', reliability: 'retailer_product' });
  });
  test('a sold item is marked sold and out of stock', () => {
    const p = parse(therealrealFixture({ availability: 'https://schema.org/OutOfStock' }));
    expect(p.sold).toBe(true);
    expect(p.variants[0]!.availability).toBe('out_of_stock');
  });
  test('condition is new only when the listing says so, otherwise unknown', () => {
    expect(parse(therealrealFixture({ itemCondition: 'https://schema.org/NewCondition' })).condition).toBe('new');
    expect(parse(therealrealFixture({ itemCondition: 'https://schema.org/RefurbishedCondition' })).condition).toBe('unknown');
  });
  test('bare numbers in the description are not read', () => {
    const p = parse(therealrealFixture({ description: 'Great tee. Pit to pit 20, length 28.' }));
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/unit/i);
  });
  test('a page whose own address is another listing is refused', () => {
    const p = parse(therealrealFixture({ canonical: 'https://www.therealreal.com/other/page-999999999' }));
    expect(p.variants).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/another listing/i);
  });
});
