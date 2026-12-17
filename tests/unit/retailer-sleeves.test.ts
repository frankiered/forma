import { describe, expect, test } from 'vitest';
import { sleevesFromShoulder } from '@/retailers/sleeves';

describe('sleeves measured from the center back', () => {
  test('lose half the shoulder, where the table gives one', () => {
    const rows = [['Size', 'Across Shoulder', 'Sleeve Length'], ['S', '17"', '17 1/2"'], ['M', '18"', '18 1/4"']];
    expect(sleevesFromShoulder(rows, 'in')).toEqual([['Size', 'Across Shoulder', 'Sleeve from shoulder'], ['S', '17"', '22.9 cm'], ['M', '18"', '23.5 cm']]);
    expect(sleevesFromShoulder([['Size', 'Sleeve Length', 'Shoulder to Shoulder'], ['M', '34', '18']], 'in')[1]).toEqual(['M', '63.5 cm', '18']);
  });
  test('say where they start, where the table gives no shoulder', () => {
    expect(sleevesFromShoulder([['Size', 'Sleeve Length'], ['M', '34 1/4']], 'in')).toEqual([['Size', 'Sleeve length from center back'], ['M', '34 1/4']]);
  });
  test('stay as they are when they start at the shoulder', () => {
    for (const row of [['S', '17', '8'], ['S', '17', '24 3/4'], ['S', '45 cm', '61 cm']]) {
      const rows = [['Size', 'Shoulder', 'Sleeve Length'], row];
      expect(sleevesFromShoulder(rows, 'in')).toBe(rows);
    }
    const openings = [['Size', 'Sleeve Opening'], ['M', '14 1/2']];
    expect(sleevesFromShoulder(openings, 'in')).toBe(openings);
  });
});
