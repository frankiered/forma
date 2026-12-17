import { describe, expect, test } from 'vitest';
import { labelSize, type LabelBody } from '@/domain/labelSize';

// Invented numbers. Waist 88.9 cm is 35 in, chest 96.5 cm is 38 in, neck 38 cm is about 15 in.
const body: LabelBody = { chestCm: 96.5, trouserWaistCm: 88.9, neckCm: 38 };
const none: LabelBody = { chestCm: null, trouserWaistCm: null, neckCm: null };
const size = (category: Parameters<typeof labelSize>[0]['category'], sizes: string[], over: { body?: LabelBody; usual?: string; bodyRanges?: Parameters<typeof labelSize>[0]['bodyRanges'] } = {}) =>
  labelSize({ category, sizes, bodyRanges: over.bodyRanges ?? [] }, over.body ?? body, over.usual ?? '');

describe('pants, jeans and shorts', () => {
  test('a waist in inches is the number on the label', () => {
    expect(size('trousers', ['30', '32', '33', '34', '35', '36'])).toMatchObject({ sizes: ['35'] });
    expect(size('jeans', ['30', '35', '36'])!.sentence).toBe('Your trouser waist is 35 in, and the label is a waist in inches. Many brands cut larger than they say, so check before you order.');
  });
  test('between two labels, both are named', () => expect(size('shorts', ['32', '34', '36', '38'])).toMatchObject({ sizes: ['34', '36'], spoken: '34 or 36' }));
  test('lengths beside the waist do not confuse it', () => {
    expect(size('jeans', ['34x30', '34x32', '35x30', '35x32'])).toMatchObject({ sizes: ['35x30', '35x32'], spoken: '35' });
    expect(size('jeans', ['W34 L32', 'W35 L32', '36W 32L'])!.sizes).toEqual(['W35 L32']);
    expect(size('trousers', ['34 Regular', '35 Regular', '35 Long'])!.sizes).toEqual(['35 Regular', '35 Long']);
  });
  test('European trouser sizes are sixteen more than inches', () => expect(size('trousers', ['46', '48', '50', '52', '54'])!.sizes).toEqual(['50', '52']));
  test('letters say nothing about a waist, and a usual size for tops is not used', () => expect(size('trousers', ['S', 'M', 'L'], { usual: 'M' })).toBeNull());
  test('far outside what is sold, nothing is advised', () => expect(size('trousers', ['28', '29', '30'])).toBeNull());
});

describe('jackets, shirts and knits', () => {
  test('an American jacket is the chest in inches', () => expect(size('jacket', ['36R', '38R', '38L', '40R', '42R'])!.sizes).toEqual(['38R', '38L']));
  test('a letter behind the number makes it American, also where only large ones are left', () => {
    expect(size('jacket', ['44R', '46R', '48R'])).toBeNull();
    expect(size('jacket', ['44 Regular', '46 Long'])).toBeNull();
  });
  test('a few numbers that could be either are no advice', () => expect(size('jacket', ['44', '46', '48'])).toBeNull());
  test('a European one is half the chest in centimeters', () => {
    expect(size('jacket', ['44', '46', '48', '50', '52'])!.sizes).toEqual(['48']);
    expect(size('knitwear', ['46', '48', '50', '52'])!.sizes).toEqual(['48']);
  });
  test('a collar needs a finger of room', () => {
    expect(size('shirt', ['14.5', '15', '15.5', '16', '16.5'])!.sizes).toEqual(['15.5']);
    expect(size('shirt', ['37', '38', '39', '40', '41'])!.sizes).toEqual(['39']);
  });
  test('letters fall back on the size you usually take, and say so', () => {
    expect(size('jacket', ['S', 'M', 'L'], { usual: 'm' })).toEqual({ sizes: ['M'], spoken: 'M', sentence: 'You usually take M. Nothing here says how this one is cut.' });
    expect(size('jacket', ['S', 'L'], { usual: 'M' })).toBeNull();
    expect(size('shirt', ['S', 'M'])).toBeNull();
  });
});

describe('the store’s own chart', () => {
  const rows = (measure: 'chest' | 'waist', ...r: [string, number, number][]) => r.map(([s, minCm, maxCm]) => ({ size: s, measure, minCm, maxCm }));
  test('comes before any rule about labels', () => {
    const r = size('trousers', ['S', 'M', 'L'], { bodyRanges: rows('waist', ['S', 76, 81], ['M', 82, 87], ['L', 88, 93]) })!;
    expect(r).toEqual({ sizes: ['L'], spoken: 'L', sentence: 'The store’s chart gives L for your waist. It says who the brand cuts for, not how this piece fits.' });
    expect(size('shirt', ['S', 'M'], { usual: 'S', bodyRanges: rows('chest', ['S', 88, 93], ['M', 94, 99]) })!.sizes).toEqual(['M']);
  });
  test('a chart of another part, or for sizes that are not sold, is not used', () => {
    expect(size('trousers', ['M'], { bodyRanges: rows('chest', ['M', 90, 100]) })).toBeNull();
    expect(size('shirt', ['S'], { bodyRanges: rows('chest', ['XXL', 90, 100]) })).toBeNull();
  });
});

test('without a body record nothing is guessed', () => {
  for (const [c, s] of [['trousers', ['32', '34']], ['jacket', ['38R', '40R']], ['shirt', ['15', '16']]] as const) expect(size(c, [...s], { body: none })).toBeNull();
});
test('tees are scored, so labels have no say', () => expect(size('tshirt', ['S', 'M'], { usual: 'M' })).toBeNull());
test('sizes nobody can read give nothing', () => expect(size('trousers', ['0', '1', '2', '3', 'One size', ''])).toBeNull());
