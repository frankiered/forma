import { describe, expect, test } from 'vitest';
import { closestIn, labelSize, type LabelBody } from '@/domain/labelSize';

// Invented numbers. Waist 88.9 cm is 35 in, chest 96.5 cm is 38 in, neck 38 cm is about 15 in.
const body: LabelBody = { chestCm: 96.5, trouserWaistCm: 88.9, neckCm: 38 };
const none: LabelBody = { chestCm: null, trouserWaistCm: null, neckCm: null };
const size = (category: Parameters<typeof labelSize>[0]['category'], sizes: string[], over: { body?: LabelBody; usual?: string; advice?: -1 | 0 | 1; bodyRanges?: Parameters<typeof labelSize>[0]['bodyRanges'] } = {}) =>
  labelSize({ category, sizes, bodyRanges: over.bodyRanges ?? [], advice: over.advice }, over.body ?? body, over.usual ?? '');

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
  test('letters are read as the waist most charts give them, and a usual size for tops is not used', () => {
    const r = size('trousers', ['S', 'M', 'L'], { usual: 'M' })!;
    expect(r).toMatchObject({ sizes: ['L'], spoken: 'L', sentence: 'Your trouser waist is 88.9 cm, and most size charts give L for that. Letters differ from brand to brand, so check before you order.' });
    expect(r.likelihood).toBeLessThan(0.65);
    expect(size('shorts', ['S', 'M'])).toBeNull();
  });
  test('Italian and European numbers are the waist in inches and sixteen, also when only one says so', () => {
    expect(size('trousers', ['IT 48', 'IT 50', 'IT 52'])!.sizes).toEqual(['IT 50', 'IT 52']);
    expect(size('shorts', ['EU 50'])!.sizes).toEqual(['EU 50']);
    expect(size('trousers', ['US 32', 'US 33', 'US 34', 'US 35'])!.sizes).toEqual(['US 35']);
  });
  test('French numbers are twelve more, and less sure than Italian ones', () => {
    const french = size('trousers', ['FR 44', 'FR 46', 'FR 47', 'FR 48'])!;
    expect(french.sizes).toEqual(['FR 47']);
    expect(french.likelihood).toBeLessThan(size('trousers', ['IT 48', 'IT 50', 'IT 51'])!.likelihood);
  });
  test('shorts from 36 or 40 to 46 are French waists, and say that they could be something else', () => {
    const slim: LabelBody = { ...body, trouserWaistCm: 81.3 };
    const r = size('shorts', ['40', '42', '44', '46'], { body: slim })!;
    expect(r).toMatchObject({ sizes: ['44'], sentence: 'Your trouser waist is 81.3 cm, which is about 44 on a French label. It could also be a waist in inches, so check before you order.' });
    expect(r.likelihood).toBeLessThan(0.3);
    expect(size('shorts', ['36', '38', '40', '42', '44', '46'], { body: slim })!.sizes).toEqual(['44']);
    // American runs have smaller sizes in them, or gaps.
    expect(size('shorts', ['30', '32', '34', '36', '38', '40', '42', '44'], { body: slim })!.sizes).toEqual(['32']);
    expect(size('trousers', ['40', '44'], { body: slim })).toBeNull();
    expect(size('trousers', ['40', '42', '44', '46', '48', '50', '52', '54', '56', '58', '60'], { body: slim })!.sizes).toEqual(['48']);
  });
  test('sizes that are only counted are a guess, and say so', () => {
    const r = size('shorts', ['1', '2', '3', '4'], { body: { ...body, trouserWaistCm: 84 } })!;
    expect(r).toMatchObject({ sizes: ['3'], sentence: 'Your trouser waist is 84 cm, so 3 is a guess. Sizes that are only counted mean something else at every brand.' });
    expect(r.likelihood).toBeLessThan(0.5);
  });
  test('a waist and a length are read in every spelling', () => {
    expect(size('jeans', ['34/32', '35/32', '36/32'])!.sizes).toEqual(['35/32']);
    expect(size('jeans', ['34 30', '35 30', '35 32'])!.sizes).toEqual(['35 30', '35 32']);
  });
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
    expect(size('jacket', ['S', 'M', 'L'], { usual: 'm' })).toEqual({ sizes: ['M'], spoken: 'M', sentence: 'You usually take M. Nothing here says how this one is cut.', likelihood: 0.5 });
    expect(size('jacket', ['S', 'L'], { usual: 'M' })).toBeNull();
  });
  test('without a usual size the chest decides on a letter', () => expect(size('shirt', ['S', 'M', 'L'], { body: { ...body, chestCm: 99 } })!.sentence).toBe('Your chest is 99 cm, and most size charts give M for that. Letters differ from brand to brand, so check before you order.'));
  test('a letter is the same letter in every spelling', () => {
    for (const [label, usual] of [['Medium', 'M'], ['Large', 'L'], ['X-Large', 'XL'], ['Extra Large', 'XL'], ['XX-Large', '2XL'], ['XXL', '2XL'], ['2XL', 'XXL'], ['3X-Large', '3XL'], ['XXXL', '3XL'], ['X-Small', 'XS'], ['M / Short', 'M'], ['XLT', 'XL']] as const) {
      expect(size('knitwear', ['One size', label], { usual }), label).toMatchObject({ sizes: [label], spoken: expect.stringMatching(/^(\dXL|XL|XS|M|L)$/) });
    }
    expect(size('knitwear', ['3X-Large'], { usual: 'L' })).toBeNull();
  });
  test('a stated system decides what the number is', () => {
    expect(size('jacket', ['IT 46', 'IT 48', 'IT 50'])!.sizes).toEqual(['IT 48']);
    expect(size('knitwear', ['EU 48'])!.sizes).toEqual(['EU 48']);
    expect(size('jacket', ['UK 36', 'UK 38', 'UK 40'])!.sizes).toEqual(['UK 38']);
    expect(size('jacket', ['US 44', 'US 46', 'US 48'], { body: { ...body, chestCm: 117 } })!.sizes).toEqual(['US 46']);
    expect(size('shirt', ['IT 44', 'IT 46', 'IT 48', 'IT 50'])!.sizes).toEqual(['IT 48']);
  });
  test('a French top is four less than an Italian one', () => expect(size('jacket', ['FR 42', 'FR 44', 'FR 46', 'FR 48'])!.sizes).toEqual(['FR 44']));
  test('a shirt in steps of two is a chest, in steps of one a collar', () => {
    const big: LabelBody = { chestCm: 112, trouserWaistCm: null, neckCm: 38 };
    expect(size('shirt', ['38', '40', '42', '44', '46'], { body: big })).toMatchObject({ sizes: ['44'], sentence: expect.stringContaining('the label is a chest in inches') });
    expect(size('shirt', ['36', '38', '40', '42'])!.sizes).toEqual(['38']);
    expect(size('shirt', ['38', '39', '40', '41', '42'], { body: big })).toMatchObject({ sizes: ['39'], sentence: expect.stringContaining('the collar in centimeters') });
  });
  test('counted jackets are read by the chest', () => expect(size('jacket', ['1', '2', '3', '4', '5'])!.sizes).toEqual(['2']));
  test('the store’s advice moves the choice by one size and is said', () => {
    expect(size('jacket', ['S', 'M', 'L'], { usual: 'M', advice: 1 })).toMatchObject({ sizes: ['L'], sentence: 'You usually take M. The store says to take a size up.' });
    expect(size('jacket', ['IT 46', 'IT 48', 'IT 50'], { advice: -1 })!.sizes).toEqual(['IT 46']);
    expect(size('jacket', ['IT 46', 'IT 48', 'IT 50'], { advice: 0 })!.sizes).toEqual(['IT 48']);
  });
});

describe('the store’s own chart', () => {
  const rows = (measure: 'chest' | 'waist', ...r: [string, number, number][]) => r.map(([s, minCm, maxCm]) => ({ size: s, measure, minCm, maxCm }));
  test('comes before any rule about labels', () => {
    const r = size('trousers', ['S', 'M', 'L'], { bodyRanges: rows('waist', ['S', 76, 81], ['M', 82, 87], ['L', 88, 93]) })!;
    expect(r).toEqual({ sizes: ['L'], spoken: 'L', sentence: 'The store’s chart gives L for your waist. It says who the brand cuts for, not how this piece fits.', likelihood: 0.6 });
    expect(size('shirt', ['S', 'M'], { usual: 'S', bodyRanges: rows('chest', ['S', 88, 93], ['M', 94, 99]) })!.sizes).toEqual(['M']);
  });
  test('a chart of another part, or for sizes that are not sold, is not used', () => {
    expect(size('trousers', ['S'], { bodyRanges: rows('chest', ['S', 90, 100]) })).toBeNull();
    expect(size('shirt', ['S'], { body: { ...body, chestCm: 103 }, bodyRanges: rows('chest', ['XXL', 98, 108]) })).toBeNull();
  });
});

test('without a body record nothing is guessed', () => {
  for (const [c, s] of [['trousers', ['32', '34']], ['jacket', ['38R', '40R']], ['shirt', ['15', '16']], ['shorts', ['S', 'M']], ['jacket', ['1', '2']], ['knitwear', ['IT 48']]] as const) expect(size(c, [...s], { body: none })).toBeNull();
});
test('tees are scored, so labels have no say', () => expect(size('tshirt', ['S', 'M'], { usual: 'M' })).toBeNull());
test('sizes nobody can read give nothing', () => expect(size('trousers', ['0', '1', '2', '3', 'One size', ''])).toBeNull());
test('no label is ever certain', () => {
  for (const [c, s] of [['trousers', ['35']], ['jacket', ['38R']], ['jacket', ['48', '50', '52', '54']], ['shirt', ['39', '40']], ['shirt', ['15.5']], ['polo', ['S', 'M']]] as const) {
    const r = size(c, [...s]);
    expect(r!.likelihood, s.join()).toBeGreaterThan(0.2);
    expect(r!.likelihood, s.join()).toBeLessThan(0.9);
  }
});
test('only one size without an open question is the one to open on', () => {
  expect(closestIn(size('jacket', ['36R', '38R', '40R']))).toBe('38R');
  expect(closestIn(size('shorts', ['34', '36']))).toBeNull();
  expect(closestIn(null)).toBeNull();
});
