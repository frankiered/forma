import { describe, expect, test } from 'vitest';
import { readSize } from '@/server/search/size';

describe('a size as a store writes it', () => {
  test.each([
    ['M', 'M'], ['Medium', 'M'], ['XXL', '2XL'], ['3X-Large', '3XL'], ['X-Small', 'XS'],
  ])('%s is %s', (written, size) => expect(readSize(written).size).toBe(size));
  test('a waist with its inseam is one waist, however the two are joined', () => {
    for (const written of ['30x32', '30 32', 'W30 L32', '30/32']) expect(readSize(written)).toMatchObject({ size: '30', second: '32' });
  });
  test('two waists that stand next to each other are one size, named by the smaller', () => expect(readSize('32/33')).toMatchObject({ size: '32' }));
  test('a tall letter is that letter, longer', () => {
    expect(readSize('LT').size).toBe('L');
    expect(readSize('2XLT').size).toBe('2XL');
  });
});
