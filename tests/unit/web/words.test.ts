import { describe, expect, it } from 'vitest';
import { firstLink, safeNext } from '@/lib/links';
import { readAt } from '@/lib/when';
import { verdictLine, verdictSize } from '@/lib/verdict';
import { brandAt } from '@/domain/words';

describe('who made it and who sells it', () => {
  it('names a shop that sells its own clothes once', () => {
    expect(brandAt('Gramicci', 'END. Clothing')).toBe('Gramicci at END. Clothing');
    expect(brandAt('Everlane', 'Everlane')).toBe('Everlane');
    expect(brandAt('Alo Yoga', 'Alo')).toBe('Alo Yoga');
    expect(brandAt('SUNSPEL', 'Sunspel')).toBe('Sunspel');
    expect(brandAt('', 'Zara')).toBe('At Zara');
    expect(brandAt('Aloe Studio', 'Alo')).toBe('Aloe Studio at Alo');
    expect(brandAt('Theory', null)).toBe('Theory');
    expect(brandAt('', null)).toBe('');
  });
});
describe('links', () => {
  it('finds the shop link in whatever was pasted or shared', () => {
    expect(firstLink('https://shop.example/tee?color=navy')).toBe('https://shop.example/tee?color=navy');
    expect(firstLink('Look at this: https://shop.example/tee. Nice?')).toBe('https://shop.example/tee');
    expect(firstLink('www.shop.example/tee')).toBe('https://www.shop.example/tee');
    expect(firstLink('shop.example/products/tee')).toBe('https://shop.example/products/tee');
  });
  it('leaves a plain request alone', () => {
    expect(firstLink('navy heavy cotton tee under $80')).toBeNull();
    expect(firstLink('javascript:alert(1)')).toBeNull();
    expect(firstLink('100% cotton, 50/50 blend')).toBeNull();
  });
  it('only returns to pages inside Forma after signing in', () => {
    expect(safeNext('/share?url=https%3A%2F%2Fa.example')).toBe('/share?url=https%3A%2F%2Fa.example');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('/\\evil.example')).toBe('/');
    expect(safeNext('/sign-in?next=/saved')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
});

describe('the verdict line', () => {
  it('says the headline once', () => {
    expect(verdictLine('Take the medium', 'Take the medium. The chest is yours.')).toBe('Take the medium. The chest is yours.');
    expect(verdictLine('Take the medium', 'The chest is yours.')).toBe('Take the medium. The chest is yours.');
    expect(verdictLine('Leave it.', '')).toBe('Leave it.');
  });
  it('sets long sentences smaller', () => {
    expect(verdictSize('Take the medium.')).toBe('large');
    expect(verdictSize('x'.repeat(100))).toBe('medium');
    expect(verdictSize('x'.repeat(200))).toBe('small');
  });
});

describe('when something was read', () => {
  const now = new Date('2026-06-10T15:00:00');
  it('names the moment in plain words', () => {
    expect(readAt(null, now)).toBe('Never read');
    expect(readAt(new Date('2026-06-10T14:59:30').toISOString(), now)).toBe('Read just now');
    expect(readAt(new Date('2026-06-10T09:05:00').toISOString(), now)).toBe('Read today at 9:05 AM');
    expect(readAt(new Date('2026-06-09T21:30:00').toISOString(), now)).toBe('Read yesterday at 9:30 PM');
    expect(readAt(new Date('2026-06-02T21:30:00').toISOString(), now)).toBe('Read Jun 2, 8 days ago');
  });
});
