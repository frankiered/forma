import { describe, expect, test } from 'vitest';
import { conditionOf, sellerMeasurements } from './resale';

const read = (text: string) => sellerMeasurements(text, 'L').measurements.map((m) => `${m.field} ${m.cm}`);
describe('a seller\'s own words', () => {
  test.each(['Size L in great condition. Chest 21, length 28', 'Sizes run small in this brand. Pit to pit 21', 'Size large, ships in one day. Chest 21'])('the word "in" is not a unit: %s', (text) => expect(read(text)).toEqual([]));
  test.each(['Pit to pit 21 in great condition', 'Length 28 in black'])('"in" followed by a word is not a unit either: %s', (text) => expect(read(text)).toEqual([]));
  test('a stated unit still counts for the whole list', () => {
    expect(read('Measurements in inches: pit to pit 21, length 28')).toHaveLength(2);
    expect(read('Measurements (cm): pit to pit 54, length 71')).toEqual(['chest 54', 'frontLength 71']);
    expect(read('Pit to pit: 21 in. Length: 28 in.')).toHaveLength(2);
    expect(read('Pit to pit 21", length 28"')).toHaveLength(2);
  });
  test('a chest that can only be all the way around is not stored as a flat width', () => expect(read('Chest 42 inches')).toEqual([]));
  test('like new is still used', () => {
    expect(conditionOf('like new')).toBe('used');
    expect(conditionOf('https://schema.org/NewCondition')).toBe('new');
    expect(conditionOf('https://schema.org/UsedCondition')).toBe('used');
  });
});
