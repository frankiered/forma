import { describe, expect, test } from 'vitest';
import type { FieldView } from '@/contract/v1';
import { gapWords } from '@/components/product/Tape';
import { answer, fitLine, sizeWord } from '@/domain/words';
import { toneOf } from '@/lib/verdict';

describe('the answer in words', () => {
  test('names the size, and how likely it is', () => {
    expect(fitLine('try_first', 0.7, 'M', false)).toBe('Medium likely fits.');
    expect(fitLine('try_first', 0.5, '33 or 34', false)).toBe('Size 33 or 34 may fit.');
    expect(fitLine('try_first', 0.3, 'L', true)).toBe('Large is a long shot, but is sold out.');
    expect(fitLine('strong', 0.9, 'M or L', false)).toBe('Strong match in medium or large.');
    expect(fitLine('skip', 0.1, 'M', false)).toBe('Unlikely to fit.');
  });
  test('only a measured piece can be a strong match, and an estimate never says so', () => expect([answer('strong', 0.9), answer('try_first', 0.95), answer('try_first', null)]).toEqual(['Strong match', 'Likely fits', 'Try it first']));
  test('a size is said as people say it', () => expect(['M', 'XL Tall', 'S or M', '32 or 33', 'IT 50'].map(sizeWord)).toEqual(['Medium', 'Extra large tall', 'Small or medium', 'Size 32 or 33', 'Size IT 50']));
  test('a size that a shop spells out is said the same way', () =>
    expect(['Large', 'X-Large', 'XX-Large', '3X-Large', 'X-Small', 'Small or Medium', 'WAIST US 33', 'WAIST US 33 or WAIST US 34'].map(sizeWord))
      .toEqual(['Large', 'Extra large', 'Extra extra large', 'Size 3XL', 'Extra small', 'Small or medium', 'Size 33', 'Size 33 or 34']));
  test('what likely fits has the color of good news', () => expect([toneOf('try_first', 0.6), toneOf('try_first', 0.59), toneOf('skip', 0.9)]).toEqual(['works', 'care', 'care']));
});

describe('one part of the garment', () => {
  const field = (over: Partial<FieldView>): FieldView => ({ field: 'chest', label: 'Chest', cm: null, bands: [], position: 'unknown', ownedCm: null, differenceCm: null, comparable: true, landmark: null, estimate: null, aim: null, ...over });
  const aim = { min: 52, max: 55, from: 'body' as const };
  const estimate = (cm: number, sd = 2) => ({ cm, sd, why: 'the size chart' });
  test('an estimate says about, and is never called measured', () => {
    expect(gapWords(field({ estimate: estimate(60), aim }), 'cm')).toEqual({ text: 'About 5 cm wide', tone: 'care' });
    expect(gapWords(field({ estimate: estimate(53), aim }), 'cm')).toEqual({ text: 'Right for your build', tone: 'works' });
    expect(gapWords(field({ estimate: estimate(55.4), aim }), 'cm').text).toBe('Right for your build');
  });
  test('a gap smaller than the error of the estimate is no reason for care', () => expect(gapWords(field({ estimate: estimate(56, 3), aim }), 'cm')).toEqual({ text: 'About 1 cm wide', tone: 'soft' }));
  test('a measured number without a trial range is held against what should fit', () => expect(gapWords(field({ cm: 50, aim }), 'cm')).toEqual({ text: '2 cm narrow', tone: 'care' }));
  test('a trial range comes first', () => expect(gapWords(field({ cm: 53, bands: [{ fabric: 'low', min: 52, max: 54 }], position: 'within', aim }), 'cm')).toEqual({ text: 'In your range', tone: 'works' }));
  test('nothing known is said as such', () => expect(gapWords(field({}), 'cm')).toEqual({ text: 'Not published', tone: 'soft' }));
});
