import { describe, expect, it } from 'vitest';
import { feltLine } from '@/lib/verdict';

describe('how an owned piece feels, in one line', () => {
  it('says so when nothing was rated', () => {
    expect(feltLine({})).toBe('You have not said yet how this one feels.');
  });
  it('is glad when everything rated was right', () => {
    expect(feltLine({ chest: 0, shoulders: 0 })).toBe('Everything you rated feels just right.');
  });
  it('names what is off, the worst first, and lets the rest be right', () => {
    expect(feltLine({ chest: -1, bodyLength: 2, shoulders: 0 })).toBe('The body is clearly long and the chest slightly tight. The rest feels just right.');
  });
  it('does not claim the rest is right when nothing else was rated', () => {
    expect(feltLine({ chest: -1 })).toBe('The chest is slightly tight.');
  });
  it('names three parts and counts the others', () => {
    expect(feltLine({ chest: -1, bodyLength: 3, waist: 2, collar: 1 })).toBe('The body is far too long, the waist clearly loose and the chest slightly tight. One more part is off.');
  });
});
