import { describe, expect, test } from 'vitest';
import type { ParsedProduct } from '@/server/import/types';
import { evaluateProduct } from '@/server/services/analysis';
import type { Scoring } from '@/server/services/predictions';
import { callOf, wearable } from '@/server/services/search';
import { readLabels } from '@/sizing/model.labels';
import { SETTINGS } from '../../fixtures/garments';

/** Mistakes that were found by holding the stores' whole lists against the brands' own charts on 2026-12-17. The person is invented: chest 100, waist 85, trouser waist 88, hip 101, neck 39, 179 tall. */
const body = { fullChestCm: 100, naturalWaistCm: 85, trouserWaistCm: 88, seatCm: 101, neckCm: 39, heightCm: 179 };
const about = (ranges: boolean) => ({
  references: [], garments: [], body, unit: 'cm', usualSize: 'M', labelBody: { chestCm: 100, trouserWaistCm: 88, neckCm: 39 }, settings: ranges ? SETTINGS : { ...SETTINGS, bands: { low: null, medium: null } },
}) as unknown as Scoring;
const ask = (category: string, title: string, sizes: string[], over: Partial<ParsedProduct> = {}, ranges = false) => {
  const piece = {
    retailer: 'shopbop', url: 'https://shop.example/piece', title, brand: 'Nobody Knows', reference: '', category, country: 'US', currency: 'USD', composition: '', cut: 'standard', hemType: 'unknown', fitText: '', imageUrl: null, images: [], condition: 'new', sold: false,
    styleCode: '', season: '', notes: [], rejected: [], evidence: [], fetchedAt: '2026-01-02T00:00:00.000Z', measurements: [], bodyRanges: [], ...over,
    variants: sizes.map((size) => ({ colour: 'Navy', size, price: 100, currency: 'USD', availability: 'in_stock', note: '', url: '' })),
  } as unknown as ParsedProduct;
  const evaluated = evaluateProduct(wearable(piece), about(ranges));
  return { ...callOf(evaluated, sizes), at: (size: string) => evaluated.of(size)?.likelihood ?? null };
};
const LETTERS = ['S', 'M', 'L', 'XL'];

describe('kinds of jacket', () => {
  test.each([[false], [true]])('a coat is long on purpose, so its length says nothing against it (with trial ranges: %s)', (ranges) => {
    for (const title of ['Wool Overcoat', 'The Parka', 'Belted Trench Coat']) {
      const { fit, verdict } = ask('jacket', title, LETTERS, {}, ranges);
      expect(verdict, title).toBe('try_first');
      // The trial ranges of the fixtures are very trim, with a centimeter of room in a tee. Who likes that wants a trimmer coat too.
      expect(fit!.size, title).toMatch(ranges ? /\b[SM]\b/ : /\b[ML]\b/);
      expect(fit!.why, title).not.toMatch(/longer in the body/);
    }
  });
  test('a blazer is closer to the body than outerwear, and that does not call for a larger size', () => {
    expect(ask('jacket', 'Wool Blazer', ['44', '46', '48', '50', '52', '54', '56', '58']).fit!.size).toMatch(/\b50\b/);
    expect(ask('jacket', 'Wool Sport Coat', ['36R', '38R', '40R', '42R', '44R', '46R']).fit!.size).toMatch(/\b40R\b/);
  });
  test('in one long list, every kind keeps its own range whatever came before it', () => {
    const who = about(false);
    const size = (title: string, sizes: string[]) => callOf(evaluateProduct(wearable({ retailer: 'shopbop', brand: 'Nobody Knows', title, category: 'jacket', composition: '', fitText: '', variants: sizes.map((s) => ({ size: s })), measurements: [], bodyRanges: [], condition: 'new', cut: 'standard', hemType: 'unknown' } as unknown as ParsedProduct), who), sizes);
    const numbers = ['36', '38', '40', '42', '44', '46'];
    expect(size('Suede Trucker Jacket', LETTERS).fit!.size).toMatch(/\bM\b/);
    expect(size('Wool Overcoat', LETTERS).verdict).toBe('try_first');
    expect(size('Wool Blazer', numbers).fit!.size).toMatch(/\b40\b/);
    expect(size('Suede Trucker Jacket', LETTERS).fit!.size).toMatch(/\bM\b/);
  });
  test('a plain jacket is judged as before', () => expect(ask('jacket', 'Suede Trucker Jacket', LETTERS).fit!.size).toMatch(/\bM\b/));
});

describe('waists', () => {
  test('the leg behind a waist may have a half, or be short', () => {
    const used = (size: string) => ask('jeans', 'Straight Jeans', [size], { condition: 'used' }).at(size)!;
    for (const size of ['28 31.5', '28x25', '28 29']) expect(used(size), size).toBeLessThan(0.15);
    expect(used('34 31.5')).toBeGreaterThan(0.5);
    expect(ask('shorts', 'Cotton Shorts', ['34 9'], { condition: 'used' }).at('34 9')).toBeGreaterThan(0.4);
  });
  test('a drawcord gives way, also where the sizes are numbers', () => {
    const { at } = ask('shorts', 'Drawcord Shorts', ['30', '32', '33', '34', '36', '38', '40']);
    expect(at('33')!).toBeGreaterThan(0.6);
    expect(at('33')!).toBeGreaterThan(at('36')!);
  });
  test('sizes that are counted from 1 to 4 are as soft as letters', () => expect(ask('shorts', 'Pleated Shorts', ['1', '2', '3', '4']).fit!.likelihood).toBeGreaterThan(0.5));
  test('a long European run may begin at 36', () => expect(ask('trousers', 'Black Wool Pants', Array.from({ length: 16 }, (_, i) => String(36 + 2 * i))).fit!.size).toMatch(/\b5[02]\b/));
  test('a French size is the waist in inches and twelve, said or unsaid', () => {
    expect(ask('trousers', 'Twill Trousers', ['FR 40', 'FR 42', 'FR 44', 'FR 46', 'FR 48']).fit!.size).toMatch(/FR 4[68]/);
    expect(ask('shorts', 'Tailored Shorts', ['36', '38', '40', '42', '44', '46']).fit!.size).toMatch(/\b4[46]\b/);
  });
});

describe('labels', () => {
  const read = (category: 'shirt' | 'tshirt' | 'jacket', ...sizes: string[]) => [...readLabels(category, sizes).values()].map((l) => l?.key ?? null);
  test('a collar stays a collar with a system in front of it', () => {
    expect(read('shirt', 'EU 38', 'EU 39', 'EU 40')).toEqual(['neck 38', 'neck 39', 'neck 40']);
    expect(read('shirt', 'IT 46', 'IT 48', 'IT 50')).toEqual(['eu 46', 'eu 48', 'eu 50']);
    expect(read('jacket', 'EU 46', 'EU 48')).toEqual(['eu 46', 'eu 48']);
  });
  test('what is no size of a grown person is not read as one', () => expect(read('tshirt', 'Boys L', '12 Years', 'O/S', 'One Size', 'Kids M')).toEqual([null, null, null, null, null]));
  test('where nothing says how large it is, nothing is claimed', () => {
    for (const size of ['TIR', '#10', 'One Size', 'Boys L']) expect(ask('tshirt', 'Crewneck Tee', [size], { condition: 'used' }).fit, size).toBeNull();
    expect(ask('tshirt', 'Crewneck Tee', ['M', 'TIR']).fit!.size).toBe('M');
  });
  test('one size under two names is no choice', () => {
    expect(ask('jacket', 'Down Vest', ['Small', 'S', 'Medium', 'M', 'Large', 'L', 'X-Large', 'XL']).fit!.size).not.toMatch(/Medium or M|Large or L|Small or S/);
    expect(ask('jacket', 'Trucker Jacket', ['Small', 'Medium', 'Large']).fit!.size).toMatch(/Medium/);
  });
});

test('a set-in shoulder on a sweater is no reason for a larger size', () => {
  // As Everlane and Sunspel cut them: right in the chest, and 42 to 45 in the shoulder.
  const rows: Record<string, [number, number]> = { S: [41.5, 52], M: [43, 55.5], L: [44.5, 59.5], XL: [46, 63.5] };
  const measurements = Object.entries(rows).flatMap(([size, [shoulder, chest]]) => Object.entries({ shoulder, chest }).map(([field, cm]) => (
    { size, field, cm, originalValue: cm, originalUnit: 'cm', method: 'flat_retailer', landmark: 'similar', reliability: 'retailer_product', excerpt: `${field} ${cm}` })));
  expect(ask('knitwear', 'Cashmere Crewneck Sweater', LETTERS, { measurements } as unknown as Partial<ParsedProduct>).fit!.size).toMatch(/\bM\b/);
});

test.each<[string, string, Record<string, number>, RegExp]>([
  // As brands that cut slim measure their clothes. Their own charts name this size for a chest of 100.
  ['shirt', 'Flannel Shirt', { S: 52, M: 54.5, L: 57, XL: 59.5 }, /\bM\b/],
  ['polo', 'Jersey Polo', { S: 49.5, M: 52.5, L: 55.5, XL: 58.5 }, /\bM\b/],
  ['tshirt', 'Midweight T-shirt', { S: 49.5, M: 52.5, L: 55.5, XL: 58.5 }, /\bM\b/],
  ['jacket', 'Boiled Wool Overcoat', { S: 55, M: 57.5, L: 60, XL: 62.5, XXL: 65 }, /\b[ML]\b/],
  ['jacket', 'Corduroy Blazer', { 36: 49.5, 38: 52, 40: 54.5, 42: 57, 44: 59.5, 46: 62 }, /\b40\b/],
])('a measured %s that is cut slim still fits in the size it was cut for: %s', (category, title, chests, own) => {
  const measurements = Object.entries(chests).map(([size, cm]) => ({ size, field: 'chest', cm, originalValue: cm, originalUnit: 'cm', method: 'flat_retailer', landmark: 'similar', reliability: 'retailer_product', excerpt: `chest ${cm}` }));
  const { fit } = ask(category, title, Object.keys(chests), { measurements } as unknown as Partial<ParsedProduct>);
  expect(fit!.size).toMatch(own);
  expect(fit!.size).not.toMatch(/X/);
});

test('what the model expects in exactly your size lies inside the range it is held against', () => {
  // Somebody in the middle of a size chart. Where the two disagree, every piece leans to another size.
  const middling = { fullChestCm: 100, naturalWaistCm: 84.5, trouserWaistCm: 86.5, seatCm: 103, neckCm: 39, heightCm: 178 };
  for (const [category, title, size, measure, cm] of [
    ['tshirt', 'Crewneck Tee', 'M', 'chest', 100], ['polo', 'Pique Polo', 'M', 'chest', 100], ['shirt', 'Oxford Shirt', 'M', 'chest', 100], ['knitwear', 'Crewneck Sweater', 'M', 'chest', 100], ['jacket', 'Trucker Jacket', 'M', 'chest', 100],
    ['jacket', 'Wool Blazer', '50', 'chest', 100], ['jacket', 'Wool Overcoat', 'M', 'chest', 100], ['trousers', 'Chino Trousers', '34', 'waist', 86.5], ['trousers', 'Drawstring Trousers', 'M', 'waist', 86.5], ['jeans', 'Straight Jeans', '34', 'waist', 86.5], ['shorts', 'Chino Shorts', '34', 'waist', 86.5],
  ] as const) {
    const piece = wearable({ retailer: 'nowhere', brand: 'Nobody Knows', title, category, composition: '', fitText: '', variants: [{ size }], measurements: [], bodyRanges: [{ size, measure, minCm: cm, maxCm: cm }], condition: 'new', cut: 'standard', hemType: 'unknown' } as unknown as ParsedProduct);
    const { judged } = evaluateProduct(piece, { ...about(false), body: middling } as unknown as Scoring).of(size)!;
    expect(judged.length, title).toBeGreaterThan(3);
    for (const j of judged) expect(j.distanceCm, `${title}, ${j.field}: ${j.cm.toFixed(1)} against ${j.target.min.toFixed(1)} to ${j.target.max.toFixed(1)}`).toBeLessThanOrEqual(0.6);
  }
});
