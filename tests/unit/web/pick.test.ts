import { describe, expect, it } from 'vitest';
import { firstPick } from '@/lib/pick';
import { catalogLine, inSentence, sizeWord, verdictParts } from '@/lib/verdict';

const variant = (colour: string, size: string, availability: 'in_stock' | 'out_of_stock' = 'in_stock') => ({ colour, size, availability });
const piece = (change: Partial<Parameters<typeof firstPick>[0]> = {}) => ({ sizes: ['S', 'M', 'L'], colours: ['Navy', 'Ecru'], variants: [variant('Navy', 'S'), variant('Navy', 'M')], chosen: null, analysis: { closestSize: null }, ...change });
const ask = (q = '') => new URLSearchParams(q);

describe('the size a piece opens on', () => {
  it('is never guessed for someone who has not said one', () => {
    expect(firstPick(piece(), ask(), '').size).toBe('');
    expect(firstPick(piece(), ask(), 'XL').size).toBe('');
    expect(firstPick(piece(), ask('size=XXS'), '').size).toBe('');
  });
  it('is the one in the address, then the one the link pointed at, then the closest, then the usual one', () => {
    const full = piece({ chosen: { colour: 'Ecru', size: 'L' }, analysis: { closestSize: 'M' } });
    expect(firstPick(full, ask('size=S&color=Navy'), 'M')).toEqual({ size: 'S', colour: 'Navy' });
    expect(firstPick(full, ask(), 'M')).toEqual({ size: 'L', colour: 'Ecru' });
    expect(firstPick(piece({ analysis: { closestSize: 'M' } }), ask(), 'L').size).toBe('M');
    expect(firstPick(piece(), ask(), ' m ').size).toBe('M');
  });
  it('needs no question when the piece only comes in one', () => {
    expect(firstPick(piece({ sizes: ['48'] }), ask(), '').size).toBe('48');
    expect(firstPick(piece({ sizes: [] }), ask(), 'M').size).toBe('');
  });
});

describe('sizes the way shops write them', () => {
  it('reads them out in words', () => {
    expect([sizeWord('M'), inSentence('M')]).toEqual(['Medium', 'medium']);
    expect([sizeWord('M Regular'), inSentence('M Regular')]).toEqual(['Medium regular', 'medium regular']);
    expect([sizeWord('XXXL'), inSentence('XXXL')]).toEqual(['Size XXXL', 'size XXXL']);
    expect(inSentence('32 x 34')).toBe('size 32 x 34');
  });
});

describe('the advice in a catalog', () => {
  const item = (size: string, sentence: string, product: { headline: string; closestSize: string | null }) => catalogLine({ size, sentence, product });
  it('is the short headline when it speaks about this size, or about no size at all', () => {
    expect(item('M', 'Nothing measured falls outside your ranges.', { headline: 'Take the medium.', closestSize: 'M' })).toBe('Take the medium.');
    expect(item('M', 'Forma has no widths and lengths to hold this against yet. Add them under Profile, Trial ranges.', { headline: 'Set your trial ranges first.', closestSize: null })).toBe('Set your trial ranges first.');
    expect(item('M', 'Kept for reference. Not scored.', { headline: 'Kept for reference', closestSize: null })).toBe('Kept for reference.');
  });
  it('speaks about the saved size when another one is closer', () => {
    expect(item('L', 'The chest is 3 cm wide. The hem is too.', { headline: 'Take the medium.', closestSize: 'M' })).toBe('The chest is 3 cm wide.');
  });
  it('splits a headline from its reason without saying it twice', () => {
    expect(verdictParts('Kept for reference', 'Kept for reference. Sweaters are not scored yet.')).toEqual(['Kept for reference.', 'Sweaters are not scored yet.']);
    expect(verdictParts('Set your trial ranges first.', 'Forma has no widths yet.')).toEqual(['Set your trial ranges first.', 'Forma has no widths yet.']);
    expect(verdictParts('Leave it.', '')).toEqual(['Leave it.', '']);
  });
});
