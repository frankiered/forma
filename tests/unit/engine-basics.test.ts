import { describe, expect, test } from 'vitest';
import { defaultSettings } from '@/engine/settings';
import { scoreField, scoreGarment } from '@/engine/score';
import { nominalChestDifference, shapeFlags, shapeMetrics } from '@/engine/shape';
import { SCORED_FIELDS } from '@/engine/types';
import { approxCircumference, formatLength, halveCircumference, parseLength, toCm } from '@/engine/units';
import { ALPHA, BETA, BODY, GAMMA, IDEAL_LOW, SETTINGS, garment, m } from '../fixtures/garments';

describe('unit conversion', () => {
  test('inches convert at exactly 2.54', () => {
    expect(toCm(10, 'in')).toBeCloseTo(25.4, 10);
    expect(toCm(52, 'cm')).toBe(52);
  });
  test.each([
    ['20 3/4', 20.75, null], ['20¾', 20.75, null], ['20.5 in', 20.5, 'in'], ['21"', 21, 'in'], ['21 1/2″', 21.5, 'in'],
    ['52,5 cm', 52.5, 'cm'], ['1/2', 0.5, null], [' 27 inches ', 27, 'in'],
  ])('reads %s', (text, value, unit) => {
    expect(parseLength(text)).toEqual({ value, unit });
  });
  test.each(['', '-', 'n/a', '38-40', '38 – 40', 'M', '12 34 56', '0', '-4'])('refuses %j as a single length', (text) => {
    expect(parseLength(text)).toBeNull();
  });
  test('formats in both units', () => {
    expect(formatLength(50.8, 'cm')).toBe('50.8 cm');
    expect(formatLength(50.8, 'in')).toBe('20 in');
    expect(formatLength(48.25, 'cm')).toBe('48.3 cm');
  });
});

describe('flat width and circumference', () => {
  test('halves a garment circumference for widths only', () => {
    expect(halveCircumference('chest', 104)).toBe(52);
    expect(halveCircumference('hem', 96)).toBe(48);
  });
  test.each(['shoulder', 'collar', 'frontLength', 'backLength', 'sleeveLength', 'armhole'] as const)('never halves or doubles %s', (field) => {
    expect(halveCircumference(field, 60)).toBeNull();
    expect(approxCircumference(field, 60)).toBeNull();
  });
  test('doubles chest and waist only as an approximation', () => {
    expect(approxCircumference('chest', 52)).toBe(104);
    expect(approxCircumference('waist', 48)).toBe(96);
  });
});

describe('shape metrics', () => {
  test('taper, hem spread and waist to hem come from flat widths', () => {
    expect(shapeMetrics(garment({ chest: 50, waist: 45, hem: 47 }))).toEqual({ taperPct: 10, hemSpreadCm: -3, waistToHemCm: 2 });
  });
  test('missing widths stay unknown instead of becoming zero', () => {
    expect(shapeMetrics(garment({ chest: 50 }))).toEqual({ taperPct: null, hemSpreadCm: null, waistToHemCm: null });
  });
  test('a preferred tee may have less taper than another favourite', () => {
    expect(shapeMetrics(BETA).taperPct!).toBeLessThan(shapeMetrics(ALPHA).taperPct!);
    expect(BETA.overall!).toBeGreaterThan(ALPHA.overall!);
  });
});

describe('nominal chest difference', () => {
  test.each([[ALPHA, 8], [BETA, -5], [GAMMA, 3]])('is twice the flat chest minus full chest', (g, expected) => {
    expect(nominalChestDifference(g, BODY)).toBe(expected);
  });
  test('is unknown when either number is missing', () => {
    expect(nominalChestDifference(garment({}), BODY)).toBeNull();
    expect(nominalChestDifference(ALPHA, { fullChestCm: null })).toBeNull();
  });
});

describe('shape flags', () => {
  const codes = (g: Parameters<typeof shapeFlags>[0]) => shapeFlags(g, SETTINGS).map((f) => f.code);
  test('wide waist, wide hem and a hem wider than the chest raise the personal warning', () => {
    const flag = shapeFlags(GAMMA, SETTINGS).find((f) => f.code === 'poor_silhouette');
    expect(flag?.severity).toBe('warning');
    expect(flag?.text).toMatch(/provisional/i);
  });
  test('all three parts of the cluster are required', () => {
    expect(codes(garment({ chest: 54, waist: 50.5, hem: 52 }))).not.toContain('poor_silhouette');
    expect(codes(garment({ chest: 49, waist: 47, hem: 52 }))).not.toContain('poor_silhouette');
  });
  test('a curved hem alone is only weak evidence', () => {
    const flags = shapeFlags(garment({ chest: 51, waist: 46, hem: 46.5 }, { hemType: 'curved' }), SETTINGS);
    expect(flags.find((f) => f.code === 'curved_hem')?.severity).toBe('info');
    expect(flags.some((f) => f.severity === 'warning')).toBe(false);
  });
  test('a curve combined with flare is a warning', () => {
    expect(codes(garment({ chest: 49, waist: 47, hem: 50 }, { hemType: 'curved' }))).toContain('curved_and_flared');
  });
  test('scoop depth is never inferred from front and back length', () => {
    const flags = shapeFlags(garment({ frontLength: 68, backLength: 66 }, { hemType: 'curved' }), SETTINGS);
    expect(flags.some((f) => /scoop depth is unknown/i.test(f.text))).toBe(true);
    expect(JSON.stringify(flags)).not.toMatch(/scoop[^.]*\d/i);
  });
});

describe('field scores', () => {
  const band = { min: 44, max: 46 };
  test('inside the band, edges included, scores 100', () => {
    expect(scoreField(44, band, 1)).toEqual({ score: 100, distanceCm: 0, direction: 'within' });
    expect(scoreField(46, band, 1).score).toBe(100);
  });
  test('loses 25 points per scale unit outside the band', () => {
    expect(scoreField(47, band, 1)).toEqual({ score: 75, distanceCm: 1, direction: 'above' });
    expect(scoreField(43, band, 0.5)).toEqual({ score: 50, distanceCm: 1, direction: 'below' });
    expect(scoreField(49, band, 1.5).score).toBe(50);
  });
  test('never goes below zero', () => expect(scoreField(80, band, 1).score).toBe(0));
});

describe('starting settings', () => {
  test('weights match the specification and sum to 100', () => {
    expect(defaultSettings.weights).toEqual({ shoulder: 18, chest: 17, waist: 20, hem: 15, frontLength: 12, sleeveLength: 8, sleeveOpening: 6, collar: 4 });
    expect(Object.values(defaultSettings.weights).reduce((a, b) => a + b, 0)).toBe(100);
  });
  test('scales are 0.5 for opening, 1.5 for front length, 1 otherwise', () => {
    for (const f of SCORED_FIELDS) expect(defaultSettings.scales[f]).toBe(f === 'sleeveOpening' ? 0.5 : f === 'frontLength' ? 1.5 : 1);
  });
  test('code ships without any personal band', () => {
    expect(defaultSettings.bands).toEqual({ low: null, medium: null });
    expect(defaultSettings.silhouetteWarning).toBeNull();
  });
});

describe('garment score', () => {
  test('contributions add up to the score', () => {
    const r = scoreGarment(garment({ ...IDEAL_LOW, waist: 49 }), 'low', SETTINGS);
    expect(r.score).toBeCloseTo(90, 5);
    expect(r.fields.reduce((a, f) => a + f.contribution, 0)).toBeCloseTo(r.score!, 5);
    expect(r.fields.find((f) => f.field === 'waist')).toMatchObject({ direction: 'above', distanceCm: 2, score: 50 });
  });
  test('weights are normalised over observed fields and missing ones earn nothing', () => {
    const r = scoreGarment(garment({ shoulder: 43, chest: 51, waist: 46, hem: 46.5 }), 'low', SETTINGS);
    expect(r.coverage).toBe(70);
    expect(r.score).toBe(100);
    expect(r.fields).toHaveLength(4);
  });
  test.each<[string, (keyof typeof IDEAL_LOW)[]]>([
    ['coverage below 60', ['shoulder', 'chest', 'sleeveLength', 'frontLength']],
    ['no chest', ['shoulder', 'waist', 'hem', 'frontLength', 'sleeveLength']],
    ['no shoulder', ['chest', 'waist', 'hem', 'frontLength', 'sleeveLength']],
  ])('withholds the number with %s', (_name, keep) => {
    const r = scoreGarment(garment(Object.fromEntries(keep.map((k) => [k, IDEAL_LOW[k]]))), 'low', SETTINGS);
    expect(r.score).toBeNull();
    expect(r.withheldBecause.length).toBeGreaterThan(0);
  });
  test('a conflicting or differently measured field is left out, not guessed', () => {
    expect(scoreGarment(garment(IDEAL_LOW, { conflicts: ['waist'] }), 'low', SETTINGS).coverage).toBe(80);
    const g = garment(IDEAL_LOW);
    g.measurements.hem = m(46, { landmark: 'different' });
    g.measurements.collar = m(21, { method: 'stretched' });
    expect(scoreGarment(g, 'low', SETTINGS).coverage).toBe(81);
  });
  test('context fields such as upper sleeve and armhole never change the score', () => {
    const base = scoreGarment(garment({ ...IDEAL_LOW, waist: 48 }), 'low', SETTINGS).score;
    expect(scoreGarment(garment({ ...IDEAL_LOW, waist: 48, upperSleeve: 12, armhole: 40, backLength: 90 }), 'low', SETTINGS).score).toBe(base);
  });
  test('a brand-wide chart cannot produce a score', () => {
    const g = garment(IDEAL_LOW);
    for (const k of Object.keys(IDEAL_LOW) as (keyof typeof IDEAL_LOW)[]) g.measurements[k] = m(IDEAL_LOW[k], { reliability: 'retailer_generic' });
    const r = scoreGarment(g, 'low', SETTINGS);
    expect(r.score).toBeNull();
    expect(r.withheldBecause.join(' ')).toMatch(/brand-wide/i);
  });
});
