import { describe, expect, test } from 'vitest';
import type { ParsedProduct } from '@/server/import/types';
import { evaluateProduct } from '@/server/services/analysis';
import { usualSizes } from '@/server/services/expect';
import type { Scoring } from '@/server/services/predictions';
import { callOf, wearable } from '@/server/services/search';
import { SETTINGS } from '../../fixtures/garments';

const piece = (over: Partial<ParsedProduct> = {}): ParsedProduct => ({
  retailer: 'shopbop', url: 'https://shop.example/piece', title: 'Plain Oxford Shirt', brand: 'Nobody Knows', reference: '', category: 'shirt', country: 'US', currency: 'USD', composition: '100% cotton', cut: 'standard', hemType: 'unknown', fitText: '',
  imageUrl: null, images: [], condition: 'new', sold: false, styleCode: '', season: '', notes: [], rejected: [], evidence: [], fetchedAt: '2026-01-02T00:00:00.000Z', variants: [], measurements: [], bodyRanges: [], ...over,
} as ParsedProduct);
const sized = (...sizes: string[]): Partial<ParsedProduct> => ({ variants: sizes.map((size) => ({ colour: 'White', size, price: 100, currency: 'USD', availability: 'in_stock' as const, note: '', url: '' })) });
/** An invented person: chest 99, waist 84, trouser waist 86, seat 100, 179 tall. */
const body = { fullChestCm: 99, naturalWaistCm: 84, trouserWaistCm: 86, seatCm: 100, neckCm: 39, heightCm: 179 };
const ctx = { references: [], garments: [], settings: SETTINGS, body, labelBody: { chest: 99, waist: 84, trouserWaist: 86, hip: 100, neck: 39, height: 179 }, unit: 'cm', usualSize: 'M' } as unknown as Scoring;
const call = (p: ParsedProduct) => callOf(evaluateProduct(wearable(p), ctx), p.variants.map((v) => v.size));

describe('a piece from a list', () => {
  test.each([
    ['shirt', 'Plain Oxford Shirt', ['S', 'M', 'L', 'XL']], ['polo', 'Pique Polo', ['S', 'M', 'L', 'XL']], ['knitwear', 'Merino Crewneck Sweater', ['S', 'M', 'L', 'XL']], ['jacket', 'Suede Trucker Jacket', ['S', 'M', 'L', 'XL']],
    ['tshirt', 'Crewneck Tee', ['S', 'M', 'L', 'XL']], ['trousers', 'Flat Front Trousers', ['30', '32', '34', '36']], ['jeans', 'Straight Jeans', ['30', '32', '34', '36']], ['shorts', 'Chino Shorts', ['30', '32', '34', '36']],
  ] as const)('gets an answer for a %s of a brand nobody knows, and says what it rests on', (category, title, sizes) => {
    const { fit, verdict } = call(piece({ category, title, ...sized(...sizes) }));
    expect(fit).not.toBeNull();
    expect(fit!.likelihood).toBeGreaterThan(0);
    expect(['size_chart', 'label']).toContain(fit!.basis);
    expect(fit!.rests).toMatch(/^Estimated/);
    // Nothing that nobody measured is ever a strong match.
    expect(verdict).not.toBe('strong');
  });
  test('without any size in the list it is judged in the sizes that are usual, and no size is claimed to be there', () => {
    const p = piece();
    expect(wearable(p)).toMatchObject({ sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], assumed: true });
    const { fit, closestSize, yours } = call(p);
    expect(fit).toMatchObject({ soldOut: false });
    expect(fit!.size).toMatch(/\b(S|M|L)\b/);
    expect([closestSize, yours]).toEqual([null, []]);
  });
  test('with sizes in the list, only those count', () => {
    const w = wearable(piece(sized('S', 'M')));
    expect([w.sizes, w.assumed]).toEqual([['S', 'M'], undefined]);
  });
  test('a used piece is one garment in one size, so nothing is said when nobody names that size', () => {
    const p = piece({ condition: 'used' });
    expect(wearable(p).sizes).toEqual([]);
    expect(call(p).fit).toBeNull();
  });
});

describe('the usual sizes', () => {
  const of = (category: ParsedProduct['category'], title: string, brand = 'Nobody Knows', retailer = 'shopbop') => usualSizes({ category, title, brand, retailer, composition: '', fitText: '' });
  test('letters for the body and waists for the legs', () => {
    expect(of('jacket', 'Field Jacket')).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL']);
    expect(of('jeans', 'Straight Jeans')).toEqual(['28', '29', '30', '31', '32', '33', '34', '36', '38', '40']);
  });
  test('a brand with a size chart has its own', () => {
    const sizes = of('jeans', '501 Original Fit Jeans', "Levi's");
    expect(sizes.length).toBeGreaterThan(2);
    expect(sizes).toContain('32');
  });
});
