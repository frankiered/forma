import { describe, expect, it } from 'vitest';
import { sellerMeasurements } from '@/retailers/resale';
import { linesOf, readTape, sizeKey, sizeRemarks, styleInseam, tapeChart } from '@/retailers/used/tape';
import type { CategoryId } from '@/domain/categories';

// Invented words in the ways that sellers write them. The numbers are nobody's.
const read = (text: string, category: CategoryId = 'tshirt', size = 'M') => Object.fromEntries(readTape(text, category, [size]).taped.map((t) => [t.name, t.value]));

describe('the tape of a seller', () => {
  it('reads a name with its number behind it', () => {
    expect(read('Pit to Pit: 22.5" (45" doubled) • Length: 28"')).toEqual({ 'Pit to pit': '22.5 in', Length: '28 in' });
    expect(read('P2P: 23in Length: 29in')).toEqual({ 'Pit to pit': '23 in', Length: '29 in' });
    expect(read('Chest (Pit-to-Pit): 20 inches. Sleeve (Collar Seam to Cuff): 33 inches', 'polo')).toEqual({ 'Pit to pit': '20 in', 'Sleeve from neck': '33 in' });
    expect(read('Center Back Length: 28 1/4"', 'jacket')).toEqual({ 'Back length': '28 1/4 in' });
    expect(read('Pit-to-pit: 57 cm / Top-to-bottom: 70 cm')).toEqual({ 'Pit to pit': '57 cm', Length: '70 cm' });
  });
  it('reads a number with its name behind it', () => {
    expect(read('24” chest width, 26.5” body length, 9.5” sleeves')).toEqual({ Chest: '24 in', Length: '26.5 in', Sleeve: '9.5 in' });
    expect(read('32 in inseam and 34 in waist', 'trousers', '34')).toEqual({ Inseam: '32 in', Waist: '34 in' });
    expect(read('24.5” across chest, 30” long')).toEqual({ Chest: '24.5 in', Length: '30 in' });
    expect(read('Pocket is 6" long')).toEqual({});
  });
  it('reads the numbers of trousers under their own names', () => {
    expect(read('Waist: 17" Rise: 11" Inseam: 30" Leg opening: 8"', 'jeans', '34')).toEqual({ Waist: '17 in', Rise: '11 in', Inseam: '30 in', 'Leg opening': '8 in' });
  });
  it('keeps a number from the name on the next line', () => {
    expect(read(linesOf('<li>Short sleeve</li><li>20 inch pit to pit</li><li>27 inch length</li>', 500))).toEqual({ 'Pit to pit': '20 in', Length: '27 in' });
    expect(linesOf('One<br>two\nthree', 50)).toBe('One ¶ two ¶ three');
  });
  it('leaves a number without a unit aside, unless the text says once what all of them are in', () => {
    expect(readTape('Pit to pit 20, length 28.', 'tshirt', ['M'])).toEqual({ taped: [], bare: ['pit to pit 20', 'length 28'] });
    expect(read('Measurements in inches: pit to pit 20, length 28')).toEqual({ 'Pit to pit': '20 in', Length: '28 in' });
    expect(read('Pit to pit 20 in great condition')).toEqual({});
  });
  it('leaves out the choices of a style and the numbers of another size', () => {
    expect(read('Inseam: 28, 30, 32, 34, 36in', 'trousers', '32')).toEqual({});
    expect(read('Inseam: 30-32"', 'trousers', '32')).toEqual({});
    expect(read('Center back length: 28" (size M)', 'jacket', 'L')).toEqual({});
    expect(read('Center back length: 28" (size M)', 'jacket', 'M')).toEqual({ 'Back length': '28 in' });
    expect(read('Measurements (XL): 24” chest width', 'tshirt', 'M')).toEqual({});
    expect(read('Length: 30.5 in / 77.5 cm')).toEqual({ Length: '30.5 in' });
  });
  it('gives each of several sizes its own numbers, and none without headings', () => {
    const text = 'Small: Waist: 14" Inseam: 29" Extra-Large: Waist: 18" Inseam: 31"';
    expect(readTape(text, 'trousers', ['S', 'XL']).taped).toEqual([
      { size: 'S', name: 'Waist', value: '14 in' }, { size: 'S', name: 'Inseam', value: '29 in' }, { size: 'XL', name: 'Waist', value: '18 in' }, { size: 'XL', name: 'Inseam', value: '31 in' },
    ]);
    expect(readTape('Waist: 14" Inseam: 29"', 'trousers', ['S', 'XL']).taped).toEqual([]);
    expect(['Extra-Large', 'xl', '(size XL)'].map(sizeKey)).toEqual(['xl', 'xl', 'xl']);
  });
  it('makes a table with one row for each size, and leaves out the chest of a person', () => {
    const taped = readTape('Chest 42 inches, length 28 inches', 'tshirt', ['M']).taped;
    expect(tapeChart(taped, 'By the seller.', 'tshirt')).toEqual({ rows: [['Size', 'Length'], ['M', '28 in']], about: 'By the seller.' });
    expect(tapeChart(readTape('Length 28 inches', 'tshirt', ['']).taped, '', 'tshirt')!.rows[1]![0]).toBe('One size');
    expect(tapeChart([], '', 'tshirt')).toBeUndefined();
  });
  it('halves what goes all the way around, and keeps what lies flat', () => {
    const waist = (text: string) => sellerMeasurements(text, '34', 'trousers').measurements.map((m) => [m.field, m.cm, m.method]);
    expect(waist('Waist 34 in')).toEqual([['trouserWaistband', 43.18, 'circumference_halved']]);
    expect(waist('Waist 17 in')).toEqual([['trouserWaistband', 43.18, 'unstated']]);
  });
  it('keeps the numbers of a piece without a label', () => {
    expect(sellerMeasurements('Length 28 in', '', 'polo').measurements.map((m) => [m.size, m.field, m.cm])).toEqual([['One size', 'frontLength', 71.12]]);
  });
  it('takes the inseam of shorts from their name or from the words of the style', () => {
    const inseam = (title: string, words = '', category: CategoryId = 'shorts') => styleInseam(title, words, category, ['32'])[0]?.value;
    expect(['Relaxed 11" Cargo Short', 'Ridge Short 7"', 'Ridge 8 Inch Shorts', 'Ridge 10 in. Short'].map((t) => inseam(t))).toEqual(['11 in', '7 in', '8 in', '10 in']);
    expect(inseam('Ridge Short', 'A hiking short with a 9 inch inseam.')).toBe('9 in');
    expect([inseam('Ridge Short 32" waist'), inseam('Ridge 32" x 10" Short'), inseam('Ridge Short', 'a 7-9 inch inseam'), inseam('Ridge 11" Pant', '', 'trousers')]).toEqual([undefined, '10 in', undefined, undefined]);
  });
  it('keeps what is said about the size beyond the label', () => {
    expect(sizeRemarks('Nice knit. No size tag, please refer to measurements. Pit to pit: 22"')).toBe('No size tag, please refer to measurements.');
    expect(sizeRemarks('Fits more like a 38, check measurements. Blue.')).toBe('Fits more like a 38, check measurements.');
    expect(sizeRemarks('*Altered in waistband and tapered by previous owner.*')).toMatch(/^Altered in waistband/);
    expect(sizeRemarks('Tagged XL but has shrunk and measures more like a medium')).toMatch(/has shrunk/);
    expect(sizeRemarks('Pre-shrunk cotton with a hemmed edge. No signs of wear, use, or alteration.')).toBe('');
  });
  it('does not stall on a long text', () => {
    const long = `${'sleeve length chest 20 pit to 4 - 5 in the waist '.repeat(120)} Length: 28"`;
    const start = performance.now();
    readTape(long, 'tshirt', ['M']);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
