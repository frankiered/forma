import { describe, expect, test } from 'vitest';
import { adapterFor, storeById } from '@/retailers';
import { vestiaireFixture } from './fixture';

const url = 'https://www.vestiairecollective.com/men-clothing/t-shirts/demo-brand/demo-tee-12345678.shtml?utm_source=x';
const adapter = adapterFor(new URL(url));
const parse = (html: string) => adapter.parse([{ url, text: html, kind: 'page' }], adapter.canonical(new URL(url)), '2026-01-02T00:00:00.000Z');

describe('vestiaire', () => {
  test('matches by host only, drops tracking, and never makes its own request', () => {
    expect(adapter.id).toBe('vestiaire');
    expect(adapterFor(new URL('https://www.vestiairecollective.com.evil.example/men-clothing/t-shirts/demo-brand/demo-tee-12345678.shtml')).id).toBe('generic');
    expect(adapter.canonical(new URL(url))).toBe('https://www.vestiairecollective.com/men-clothing/t-shirts/demo-brand/demo-tee-12345678.shtml');
    expect(adapter.read).toBeUndefined();
    expect(storeById('vestiaire')!.retrieval).toEqual(['page']);
  });
  test('reads one item with its size, condition, seller and seller measurements', () => {
    const p = parse(vestiaireFixture());
    expect(p).toMatchObject({ title: 'Demo Brand Crew Tee', condition: 'used', seller: 'demo_shop', currency: 'USD' });
    expect(p.variants).toEqual([expect.objectContaining({ size: 'M', price: 31.5, availability: 'in_stock' })]);
    expect(p.measurements.find((m) => m.field === 'chest')).toMatchObject({ size: 'M', landmark: 'same', reliability: 'retailer_product' });
  });
  test('a sold item is marked sold and out of stock', () => {
    const p = parse(vestiaireFixture({ availability: 'https://schema.org/OutOfStock' }));
    expect(p.sold).toBe(true);
    expect(p.variants[0]!.availability).toBe('out_of_stock');
  });
  test('condition is new only when the listing says so, otherwise unknown', () => {
    expect(parse(vestiaireFixture({ itemCondition: 'https://schema.org/NewCondition' })).condition).toBe('new');
    expect(parse(vestiaireFixture({ itemCondition: 'https://schema.org/RefurbishedCondition' })).condition).toBe('unknown');
  });
  test('bare numbers in the description are not read', () => {
    const p = parse(vestiaireFixture({ description: 'Great tee. Pit to pit 20, length 28.' }));
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/unit/i);
  });
  test('a page whose own address is another listing is refused', () => {
    const p = parse(vestiaireFixture({ canonical: 'https://www.vestiairecollective.com/other/page-999999999' }));
    expect(p.variants).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/another listing/i);
  });
});
