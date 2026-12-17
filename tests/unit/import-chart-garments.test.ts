import { describe, expect, test } from 'vitest';
import { parseChart, readLabel, type ChartOptions } from '@/server/import/chart';

/** Tables of garments other than tees. All numbers are invented. */
const read = (text: string, o: ChartOptions) => {
  const r = parseChart(text, o);
  return { ...r, cm: (size: string, field: string) => r.measurements.find((m) => m.size === size && m.field === field)?.cm };
};

describe('trousers, jeans and shorts', () => {
  const doubled = 'Garment measurements. The contours have been calculated by measuring the garment flat and multiplying each measurement by two.\n';
  test('a shop can double the waist and leave the legs as they lie', () => {
    const r = read(`${doubled}Size\tLength\tWaist\tHip\tHem width\tFront shot\tRear shot\tInner thigh length\tThigh wide\n31\t108 cm\t86 cm\t108 cm\t25 cm\t28 cm\t39 cm\t81 cm\t27 cm\n32\t109 cm\t90 cm\t112 cm\t26 cm\t29 cm\t40 cm\t81 cm\t28 cm`, { category: 'jeans' });
    expect(Object.fromEntries(r.measurements.filter((m) => m.size === '32').map((m) => [m.field, m.cm]))).toEqual({ outseam: 109, trouserWaistband: 45, hip: 56, legOpening: 26, frontRise: 29, inseam: 81, thigh: 28 });
    expect(r.rejected.map((x) => x.what)).toEqual(['31, Rear shot: 39 cm', '32, Rear shot: 40 cm']);
  });
  test('inches all the way around, which no body chart has with a rise', () => {
    const r = read('Inches\nSize\tWaist\tFront Rise\tThigh\tKnee\tLeg Opening\tInseam\n30\t31\t10\t22\t16\t12\t32\n32\t33\t10.25\t23\t16.5\t12\t32', { category: 'jeans' });
    expect(r.questions).toEqual([]);
    expect(r.cm('32', 'trouserWaistband')).toBeCloseTo(41.91, 5);
    expect([r.cm('32', 'thigh'), r.cm('32', 'knee'), r.cm('32', 'legOpening')].map((n) => Math.round(n! * 10) / 10)).toEqual([29.2, 21, 15.2]);
    expect(r.cm('32', 'frontRise')).toBeCloseTo(26.035, 5);
  });
  test('waist and hip alone can still be a body', () => {
    expect(read('cm\nSize\tWaist\tHip\n32\t84\t100', { category: 'trousers' }).questions).toEqual(['kind']);
    expect(read('Body measurements, cm\nSize\tWaist\tHip\n32\t84\t100', { category: 'trousers' }).bodyRanges.map((b) => [b.size, b.measure, b.minCm])).toEqual([['32', 'waist', 84], ['32', 'hip', 100]]);
  });
  test('numbers that look like sizes stay numbers', () => {
    const r = read('Garment measured flat, cm\nSize\tWaist\tHip\tThigh\n28\t36\t46\t28\n30\t38\t48\t30', { category: 'trousers' });
    expect([r.cm('28', 'trouserWaistband'), r.cm('30', 'hip'), r.cm('30', 'thigh')]).toEqual([36, 48, 30]);
    const across = read('Garment measured flat, cm\nSize\t28\t30\nThigh\t28\t30\nWaist\t36\t38', { category: 'trousers' });
    expect([across.cm('30', 'thigh'), across.cm('30', 'trouserWaistband')]).toEqual([30, 38]);
  });
  test('a hip that repeats the waist is a mistake, and no trousers for men end at 47 cm', () => {
    const r = read('Garment measured flat, cm\nSize\tWaist\tHip\tInseam\n30\t42\t42\t47\n32\t44\t44\t47', { category: 'trousers' });
    expect(r.measurements.map((m) => m.field)).toEqual(['trouserWaistband', 'trouserWaistband']);
    expect(r.rejected.map((x) => x.why)).toContain('The hip repeats the waist, so one of them is wrong.');
  });
  test('shorts have short inseams and wide legs', () => {
    const r = read('Garment measured flat, cm\nSize\tInseam\tLeg opening\tWaistband\nM\t18\t31\t41', { category: 'shorts' });
    expect([r.cm('M', 'inseam'), r.cm('M', 'legOpening'), r.cm('M', 'trouserWaistband')]).toEqual([18, 31, 41]);
    expect(read('Garment measured flat, cm\nSize\tInseam\nM\t18', { category: 'trousers' }).rejected[0]!.why).toBe('Not a plausible value for trousers.');
  });
  test.each([['Inside leg', 'inseam'], ['Inseam length', 'inseam'], ['Sleeve inseam', null], ['Rise', 'frontRise'], ['Bottom width', 'legOpening'], ['Outseam', 'outseam'], ['Outer leg', 'outseam'], ['Total length', 'outseam'], ['Back rise', null], ['Waist to hem length', 'outseam'], ['Seat', 'hip'], ['Chest', null]])('%s', (label, field) => {
    expect(readLabel(label, 'jeans')?.field ?? null).toBe(field);
  });
});

describe('shirts, jackets and knitwear', () => {
  test('a shirt has a collar all the way around and a cuff', () => {
    const r = read('Garment measured flat, cm\nSize\tCollar\tCollar height\tChest\tLength\tCuff\nM\t40\t4\t56\t76\t12', { category: 'shirt' });
    expect(Object.fromEntries(r.measurements.map((m) => [m.field, m.cm]))).toEqual({ neck: 40, chest: 56, backLength: 76, cuff: 12 });
    expect(r.measurements.find((m) => m.field === 'backLength')!.landmark).toBe('unknown');
  });
  test('a coat may be longer than any tee', () => {
    const text = 'Garment measured flat, cm\nSize\tLength\tLapel\tSleeve opening\n50\t108\t9\t14';
    expect(read(text, { category: 'jacket' }).measurements.map((m) => [m.size, m.field, m.cm])).toEqual([['50', 'backLength', 108], ['50', 'lapel', 9]]);
  });
  test('a row that would be too narrow halved was never doubled', () => {
    const text = 'Garment cm. Widths have been multiplied by two.\nSize\tChest\nM\t55\nL\t58';
    expect(read(text, { category: 'polo' }).cm('M', 'chest')).toBe(55);
    expect(read(text, {}).cm('M', 'chest')).toBeUndefined();
  });
  test('without a category every row is still a row of a tee', () => {
    expect(readLabel('Inseam')).toBeNull();
    expect(readLabel('Neck')).toBeNull();
    expect(readLabel('Cuff')!.field).toBe('sleeveOpening');
  });
});

describe('a tape laid across', () => {
  const tape = (rows: string, o: ChartOptions, context = 'Measured lying flat') => { const r = read(rows, { context, ...o }); return (field: string) => { const cm = r.measurements.find((m) => m.field === field)?.cm; return cm === undefined ? null : Math.round(cm * 10) / 10; }; };
  test('is never halved, however wide the piece', () => {
    const hoodie = tape('Size\tPit to pit\tShoulder\tLength\tSleeve from shoulder\tSleeve from neck\tSleeve inseam\nXXL\t32 in\t24 in\t29 in\t23 in\t35 in\t19 in', { category: 'knitwear' });
    expect(['chest', 'shoulder', 'frontLength', 'sleeveLength'].map(hoodie)).toEqual([81.3, 61, 73.7, 58.4]);
    const pants = tape('Size\tWaist\tHip\tThigh\tRise\tInseam\tLeg opening\n36\t24 in\t25 in\t15 in\t13 in\t27 in\t11 in', { category: 'trousers', knownSizes: ['36'] });
    expect(['trouserWaistband', 'hip', 'thigh', 'frontRise', 'inseam', 'legOpening'].map(pants)).toEqual([61, 63.5, 38.1, 33, 68.6, 27.9]);
  });
  test('but numbers that were doubled are halved, also where the word flat is used', () => {
    expect(tape('Size\tChest\nM\t42 in', {}, 'Measured lying flat, then multiplied by two')('chest')).toBe(53.3);
    expect(tape('Size\tChest\nM\t42 in', {}, 'Garment circumference')('chest')).toBe(53.3);
  });
  test('pit to pit is flat by its name, and only that row', () => {
    const r = tape('Size\tPit to pit\tHem\nXL\t32 in\t45 in', {}, 'Garment measurements');
    expect([r('chest'), r('hem')]).toEqual([81.3, 57.2]);
  });
});

describe('lengths and sleeves of tops', () => {
  test.each([['shirt', 'Length', 'backLength'], ['jacket', 'Garment length', 'backLength'], ['shirt', 'Front length', 'frontLength'], ['jacket', 'Length from high point of shoulder', 'frontLength'], ['shirt', 'Back length', 'backLength'], ['tshirt', 'Length', 'frontLength'], ['knitwear', 'Length', 'frontLength'], ['polo', 'Back length', 'backLength']] as const)('%s: %s', (category, label, field) => {
    expect(readLabel(label, category)?.field).toBe(field);
  });
  test('a sleeve longer than any arm was measured from the collar, also in the small sizes of its row', () => {
    const r = read('Garment measured flat, cm\nSize\tChest\tSleeve length\nS\t54\t73\nXL\t63\t79', { category: 'jacket' });
    expect(r.measurements.map((m) => m.field)).toEqual(['chest', 'chest']);
    expect(r.rejected.map((x) => x.why)).toEqual(Array(2).fill('This sleeve was measured from the collar.'));
    expect(read('Measured lying flat, cm\nSize\tSleeve from neck\nM\t86', { category: 'shirt' }).measurements[0]).toMatchObject({ field: 'sleeveLength', cm: 86, landmark: 'different' });
  });
  test('what lay under the tape may be a tank top or an oversized shirt', () => {
    const r = read('Measured lying flat\nSize\tPit to pit\tShoulder\nL\t33.5 in\t11 in', { category: 'shirt' });
    expect([r.cm('L', 'chest'), r.cm('L', 'shoulder')].map((n) => Math.round(n!))).toEqual([85, 28]);
  });
});
