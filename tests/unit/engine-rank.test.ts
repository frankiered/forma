import { describe, expect, test } from 'vitest';
import { suggestAlterations } from '@/engine/alterations';
import { bodyChartGuidance } from '@/engine/bodyChart';
import { evaluateSize } from '@/engine/evaluate';
import { applySuggestion, reviewPrediction, suggestBandChanges, type FeedbackObservation } from '@/engine/feedback';
import { differences, nearestReference } from '@/engine/nearest';
import { rankSizes } from '@/engine/rank';
import { ALPHA, BODY, CTX, IDEAL_LOW, REFS, SETTINGS, garment, m } from '../fixtures/garments';

const size = (id: string, v: Parameters<typeof garment>[0], o: Parameters<typeof garment>[1] = {}) => garment(v, { id, label: id, ...o });

describe('ranking sizes', () => {
  test('a restrictive size cannot win through a trim waist and hem', () => {
    const r = rankSizes([
      size('S', { shoulder: 41.8, chest: 48.8, waist: 46, hem: 46.5 }),
      size('M', { shoulder: 43, chest: 51, waist: 48.5, hem: 48.5 }),
    ], CTX);
    const s = r.sizes.find((x) => x.id === 'S')!;
    const mm = r.sizes.find((x) => x.id === 'M')!;
    expect(r.closest).toBe('M');
    expect(s.evaluation.shape.taperPct!).toBeGreaterThan(0);
    expect(s.commonScore!).toBeGreaterThan(mm.commonScore!);
    expect(r.notes.join(' ')).toMatch(/S .*(chest|shoulder)/i);
  });
  test('a seriously restrictive size goes last even when the alternative is poor', () => {
    const r = rankSizes([size('XS', { ...IDEAL_LOW, chest: 46, shoulder: 39 }), size('XXL', { ...IDEAL_LOW, shoulder: 52, chest: 64, waist: 62, hem: 62 })], CTX);
    expect(r.closest).toBe('XXL');
    expect(r.goodBuy).toBe(false);
  });
  test('sizes are compared on fields they all publish', () => {
    const r = rankSizes([size('M', IDEAL_LOW), size('L', { shoulder: 45, chest: 54, sleeveLength: 21 })], CTX);
    expect(r.commonFields).toEqual(['shoulder', 'chest', 'sleeveLength']);
    expect(r.closest).toBe('M');
  });
  test('the closest size is named even when none is a good buy', () => {
    const r = rankSizes([
      size('L', { ...IDEAL_LOW, waist: 53, hem: 53, shoulder: 47, chest: 57 }),
      size('XL', { ...IDEAL_LOW, waist: 56, hem: 56, shoulder: 50, chest: 60 }),
    ], CTX);
    expect(r.closest).toBe('L');
    expect(r.goodBuy).toBe(false);
  });
  test('partial charts still give a provisional closest size without a score', () => {
    const r = rankSizes([size('S', { chest: 47, sleeveLength: 19 }), size('M', { chest: 50.5, sleeveLength: 20.2 }), size('L', { chest: 54, sleeveLength: 21.5 })], CTX);
    expect(r.closest).toBe('M');
    expect(r.provisional).toBe(true);
    expect(r.sizes.every((s) => s.evaluation.score === null)).toBe(true);
  });
  test('a size with no comparable numbers is listed as unranked', () => {
    const r = rankSizes([size('M', IDEAL_LOW), size('L', {})], CTX);
    expect(r.unranked).toEqual(['L']);
    expect(r.commonFields).toHaveLength(8);
  });
  test('unknown stretch reports when the best size depends on the fabric', () => {
    const r = rankSizes([
      size('S', { shoulder: 43.5, chest: 47.5, waist: 44.5, hem: 45.5 }, { stretch: 'unknown' }),
      size('M', { shoulder: 43.5, chest: 51.5, waist: 47, hem: 47 }, { stretch: 'unknown' }),
    ], CTX);
    expect(r.closestByFabric).toEqual({ low: 'M', medium: 'S' });
    expect(r.notes.join(' ')).toMatch(/depends on the fabric/i);
  });
  test('an unseen synthetic tee gets a full comparison', () => {
    const r = rankSizes([
      size('S', { shoulder: 41.2, chest: 48.5, waist: 45, hem: 45.6, frontLength: 63, sleeveLength: 19.4, sleeveOpening: 17, collar: 20.2 }),
      size('M', { shoulder: 42.8, chest: 50.8, waist: 47.2, hem: 47.4, frontLength: 65, sleeveLength: 20.2, sleeveOpening: 17.8, collar: 20.8 }),
      size('L', { shoulder: 44.6, chest: 53.4, waist: 49.8, hem: 50, frontLength: 67, sleeveLength: 21, sleeveOpening: 18.8, collar: 21.6 }),
    ], CTX);
    expect(r.sizes.map((s) => s.id)).toEqual(['M', 'S', 'L']);
    expect(r.sizes[0]!.evaluation.verdict).toBe('strong');
    expect(r.sizes[0]!.evaluation.nearest?.label).toBeTruthy();
    expect(r.goodBuy).toBe(true);
  });
});

describe('nearest owned tee', () => {
  test('finds the tee it was cut from', () => {
    const near = garment({ shoulder: 43.4, chest: 45.7, waist: 45, hem: 45.4, frontLength: 68, sleeveLength: 21.3 }, { stretch: 'medium' });
    expect(nearestReference(near, REFS, SETTINGS)).toMatchObject({ id: 'EX-B', claim: 'similar', sameFabric: true });
  });
  test('does not claim similarity from a couple of numbers', () => {
    expect(nearestReference(garment({ chest: 52, sleeveLength: 18 }), REFS, SETTINGS)?.claim).toBe('not_enough_data');
  });
  test('reports a fabric mismatch', () => {
    expect(nearestReference(garment({ shoulder: 43.4, chest: 45.7, waist: 45, hem: 45.4 }, { stretch: 'none' }), REFS, SETTINGS)?.sameFabric).toBe(false);
  });
  test('never returns the garment itself', () => {
    expect(nearestReference(ALPHA, REFS, SETTINGS)?.id).not.toBe('EX-A');
  });
  test('differences compare like with like', () => {
    const g = garment({ chest: 52 });
    g.measurements.waist = m(47, { landmark: 'different' });
    const d = differences(g, ALPHA);
    expect(d.find((x) => x.field === 'chest')).toMatchObject({ diffCm: 0, comparable: true });
    expect(d.find((x) => x.field === 'waist')).toMatchObject({ diffCm: null, comparable: false });
    expect(d.find((x) => x.field === 'hem')).toMatchObject({ diffCm: null, comparable: false });
  });
});

describe('alterations', () => {
  const alts = (v: Parameters<typeof garment>[0]) => suggestAlterations(evaluateSize(garment(v), CTX), CTX);
  test('a loose midsection with good shoulders suggests pinning and keeps hip clearance', () => {
    const a = alts({ ...IDEAL_LOW, waist: 49 });
    expect(a).toHaveLength(1);
    for (const word of [/pin/i, /hip/i, /sit/i, /reach/i]) expect(a[0]!.text).toMatch(word);
  });
  test('nothing is suggested when chest or shoulders restrict', () => expect(alts({ ...IDEAL_LOW, waist: 49, chest: 48.5 })).toEqual([]));
  test('nothing is suggested when shoulders are far too wide', () => expect(alts({ ...IDEAL_LOW, shoulder: 47, waist: 50 })).toEqual([]));
  test('nothing is suggested without a midsection width', () => {
    const { waist: _w, ...rest } = IDEAL_LOW;
    expect(alts(rest)).toEqual([]);
  });
});

describe('body size charts', () => {
  const rows = [
    { size: 'S', measure: 'chest' as const, minCm: 88, maxCm: 93 },
    { size: 'M', measure: 'chest' as const, minCm: 94, maxCm: 99 },
    { size: 'L', measure: 'chest' as const, minCm: 100, maxCm: 105 },
  ];
  test('gives provisional brand guidance and no garment score', () => {
    const g = bodyChartGuidance(rows, BODY)!;
    expect(g.sizes).toEqual(['M']);
    expect(g.text).toMatch(/provisional/i);
    expect(g).not.toHaveProperty('score');
  });
  test('names both sizes near an edge', () => expect(bodyChartGuidance(rows, { fullChestCm: 99.5 })!.sizes).toEqual(['M', 'L']));
  test('says nothing without a chest measurement', () => expect(bodyChartGuidance(rows, { fullChestCm: null })).toBeNull());
});

const obs = (itemId: string, waist: number, rating: number, over: Partial<FeedbackObservation> = {}): FeedbackObservation => ({
  itemId, label: itemId, fabric: 'low', isSeed: false, loggedAt: '2026-02-01', valuesCm: { waist }, ratings: { waist: rating }, ...over,
});

describe('learning from wear', () => {
  const loose = [obs('a', 46, 1), obs('b', 46.5, 2), obs('c', 47, 1)];
  test('three different tees rated loose inside the band propose a lower band', () => {
    const list = suggestBandChanges(loose, SETTINGS);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ field: 'waist', fabric: 'low', before: { min: 44.5, max: 47 }, after: { min: 44, max: 46.5 }, itemIds: ['a', 'b', 'c'] });
  });
  test('tight feedback moves the band up', () => {
    expect(suggestBandChanges([obs('a', 46, -1), obs('b', 46, -2), obs('c', 46, -1)], SETTINGS)[0]!.after).toEqual({ min: 45, max: 47.5 });
  });
  test('wearing one tee many times is one observation', () => {
    expect(suggestBandChanges([obs('a', 46, 1), obs('a', 46, 1), obs('a', 46, 1), obs('a', 46, 1)], SETTINGS)).toEqual([]);
  });
  test.each([
    ['mixed feedback', [obs('a', 46, 1), obs('b', 46, -1), obs('c', 46, 1)]],
    ['two items', [obs('a', 46, 1), obs('b', 46, 1)]],
    ['seed tees', ['a', 'b', 'c'].map((i) => obs(i, 46, 1, { isSeed: true }))],
    ['different fabrics', [obs('a', 46, 1), obs('b', 46, 1), obs('c', 44, 1, { fabric: 'medium' })]],
    ['loose ratings the band already predicted', [obs('a', 50, 1), obs('b', 51, 2), obs('c', 52, 3)]],
  ])('%s propose nothing', (_n, list) => expect(suggestBandChanges(list, SETTINGS)).toEqual([]));
  test('three good tees just outside the band widen it', () => {
    expect(suggestBandChanges([obs('a', 47.6, 0), obs('b', 47.8, 0), obs('c', 48, 0)], SETTINGS)[0]!.after).toEqual({ min: 44.5, max: 47.5 });
  });
  test('accepting returns new settings and leaves the old ones untouched', () => {
    const next = applySuggestion(SETTINGS, suggestBandChanges(loose, SETTINGS)[0]!);
    expect(next.bands.low!.waist).toEqual({ min: 44, max: 46.5 });
    expect(SETTINGS.bands.low!.waist).toEqual({ min: 44.5, max: 47 });
    expect(next.bands.medium).toEqual(SETTINGS.bands.medium);
  });
  test('a prediction is checked region by region against what was felt', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, waist: 49 }), CTX);
    expect(reviewPrediction(e, { waist: 1, chest: 0, shoulders: -1 })).toEqual([
      { region: 'shoulders', predicted: 'fine', actual: 'tight', agrees: false },
      { region: 'chest', predicted: 'fine', actual: 'fine', agrees: true },
      { region: 'waist', predicted: 'loose', actual: 'loose', agrees: true },
    ]);
  });
});
