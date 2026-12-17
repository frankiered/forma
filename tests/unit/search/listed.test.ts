import { describe, expect, test } from 'vitest';
import type { ListedPiece } from '@/retailers/contract';
import { checked } from '@/server/search/listed';

const piece = (over: Partial<ListedPiece> = {}): ListedPiece => ({
  url: 'https://www.zara.com/us/en/soft-tee-p1.html', title: 'Soft tee', brand: 'Zara', category: 'tshirt', imageUrl: null, currency: 'USD', variants: [{ colour: 'White', size: 'M', price: 20, availability: 'in_stock' }], ...over,
});
describe('what a store’s list may put on the shelf', () => {
  test('keeps the condition of a piece and the numbers of its size guide', () => {
    const chart = { rows: [['Size', 'Chest'], ['M', '104 cm']], about: 'Garment measurements.' };
    expect(checked('zara', 'tshirt', [piece({ condition: 'used', chart })])[0]).toMatchObject({ condition: 'used', chart });
  });
  test('drops numbers that make no sense, and keeps the piece', () => {
    const [p] = checked('zara', 'tshirt', [piece({ condition: 'nearly' as 'new', chart: { rows: 'none' as unknown as string[][], about: '' } })]);
    expect(p).toMatchObject({ title: 'Soft tee' });
    expect(p!.condition).toBeUndefined();
    expect(p!.chart).toBeUndefined();
  });
  test('drops a piece of another store or another garment', () => {
    expect(checked('zara', 'tshirt', [piece({ url: 'https://www.zara.com.evil.example/a' }), piece({ category: 'polo' }), piece({ title: ' ' })])).toEqual([]);
  });
});
