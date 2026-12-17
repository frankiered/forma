import { describe, expect, test } from 'vitest';
import { evaluateSize } from '@/engine/evaluate';
import { ALPHA, BETA, BODY, CTX, GAMMA, IDEAL_LOW, SETTINGS, garment, m, measures } from '../fixtures/garments';

const risk = (e: ReturnType<typeof evaluateSize>, code: string) => e.risks.find((r) => r.code === code);
const others = (id: string) => ({ ...CTX, references: CTX.references.filter((r) => r.id !== id) });

describe('verdicts', () => {
  test('an in-band, verified tee with a tested waist and hem is a strong match', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, armhole: 23, upperSleeve: 18 }), CTX);
    expect(e.score).toBe(100);
    expect(e.verdict).toBe('strong');
    expect(e.evidence.level).toBe('high');
  });
  test('a middling score says try first', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, waist: 49, hem: 49 }), CTX);
    expect(e.score!).toBeGreaterThanOrEqual(65);
    expect(e.score!).toBeLessThan(85);
    expect(e.verdict).toBe('try_first');
  });
  test('a poor score with good coverage says skip', () => {
    expect(evaluateSize(GAMMA, others('EX-C')).verdict).toBe('skip');
  });
  test('missing dimensions lower the confidence and hold back the score, not the answer', () => {
    const e = evaluateSize(garment({ chest: 51, sleeveLength: 20.5, frontLength: 65 }), CTX);
    expect(e.verdict).toBe('try_first');
    expect(e.basis).toBe('partly_measured');
    expect(e.likelihood!).toBeLessThan(evaluateSize(garment(IDEAL_LOW), CTX).likelihood!);
    expect(e.confidence.level).not.toBe('high');
    expect(e.confidence.reasons.join(' ')).toMatch(/Only 37% of what matters was measured/);
    expect(e.score).toBeNull();
    expect(e.silhouette).toBe('unresolved');
    expect(e.missingEvidence.join(' ')).toMatch(/shoulder/i);
    expect(e.missingEvidence.join(' ')).toMatch(/midsection/i);
  });
  test('a missing hem leaves the silhouette unresolved and blocks a strong match', () => {
    const g = garment(IDEAL_LOW);
    delete g.measurements.hem;
    const e = evaluateSize(g, CTX);
    expect(e.score).toBe(100);
    expect(e.silhouette).toBe('unresolved');
    expect(e.verdict).toBe('try_first');
  });
});

describe('movement', () => {
  test('a verified seriously small chest overrides a high score', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, chest: 47.5 }), CTX);
    expect(risk(e, 'chest_tight')).toMatchObject({ severity: 'serious', verified: true });
    expect(e.score!).toBeGreaterThanOrEqual(85);
    expect(e.verdict).toBe('skip');
  });
  test('the same number from an unverified source is uncertain, not a dealbreaker', () => {
    const g = garment(IDEAL_LOW);
    g.measurements.chest = m(47.5, { reliability: 'manual', landmark: 'unknown' });
    const e = evaluateSize(g, CTX);
    expect(risk(e, 'chest_tight')).toMatchObject({ severity: 'serious', verified: false });
    expect(e.verdict).toBe('try_first');
  });
  test('a slightly narrow shoulder is a caution and prevents a strong match', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, shoulder: 41.5 }), CTX);
    expect(risk(e, 'shoulder_narrow')?.severity).toBe('caution');
    expect(e.verdict).toBe('try_first');
  });
  test('a verified dealbreaker still says skip when the score is withheld', () => {
    expect(evaluateSize(garment({ chest: 46, sleeveLength: 20 }), CTX).verdict).toBe('skip');
  });
  test('a hem tighter than anything worn comfortably is flagged for ride-up with low confidence', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, hem: 45.4, waist: 44.6 }), CTX);
    expect(risk(e, 'ride_up')?.severity).toBe('caution');
    expect(risk(e, 'waist_untested')?.severity).toBe('caution');
    expect(e.confidence.level).toBe('low');
    expect(e.verdict).toBe('try_first');
  });
  test('absent upper back evidence is always reported and never inferred from shoulder width', () => {
    for (const shoulder of [40, 43, 50]) {
      const e = evaluateSize(garment({ ...IDEAL_LOW, shoulder }), CTX);
      expect(e.missingEvidence.join(' ')).toMatch(/upper back/i);
      expect(e.risks.some((r) => r.region === 'upperBack' && r.severity !== 'note')).toBe(false);
    }
  });
  test('upper sleeve is compared with worn tees, not a bicep cutoff', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, upperSleeve: 16 }), CTX);
    expect(risk(e, 'upper_sleeve_untested')?.text).toMatch(/worn/i);
  });
});

describe('stretch', () => {
  test('unknown stretch runs both fabric scenarios and uses the cautious one', () => {
    const e = evaluateSize(garment(IDEAL_LOW, { stretch: 'unknown' }), CTX);
    expect(e.scenarios.map((s) => s.fabric)).toEqual(['low', 'medium']);
    expect(e.score).toBeNull();
    expect(e.scoreRange![0]).toBeLessThan(e.scoreRange![1]);
    expect(e.scenariosDisagree).toBe(true);
    expect(e.confidence.level).toBe('low');
    expect(e.verdict).toBe('try_first');
  });
  test('elastane text alone never sets a stretch level', () => {
    const e = evaluateSize(garment(IDEAL_LOW, { stretch: 'unknown', composition: '95% cotton, 5% elastane' }), CTX);
    expect(e.scenarios).toHaveLength(2);
  });
  test('no stretch uses the low stretch bands', () => {
    expect(evaluateSize(garment(IDEAL_LOW, { stretch: 'none' }), CTX).scenarios[0]?.fabric).toBe('low');
  });
  test.each([
    ['high stretch', garment(IDEAL_LOW, { stretch: 'high' }), 'wardrobe'],
    ['another category', garment(IDEAL_LOW, { category: 'polo' }), 'tees'],
  ])('%s has no score of its own, and is still answered from the tees they like', (_n, g, from) => {
    const e = evaluateSize(g, CTX);
    expect(e.calibrated).toBe(false);
    expect(e.score).toBeNull();
    expect(e.verdict).toBe('try_first');
    expect(e.targetFrom).toBe(from);
  });
  test('a raglan is judged as usual, all but its shoulder', () => {
    const raglan = evaluateSize(garment(IDEAL_LOW, { cut: 'unusual' }), CTX);
    expect(raglan).toMatchObject({ calibrated: true, score: null, verdict: 'try_first', basis: 'measured', targetFrom: 'trial_ranges' });
    expect(raglan.judged.map((f) => f.field)).not.toContain('shoulder');
    expect(raglan.missingEvidence).toContain('Shoulder: cut in another way, so its width cannot be compared.');
    // The number on the page changes nothing, however odd it is.
    expect(evaluateSize(garment({ ...IDEAL_LOW, shoulder: 70 }, { cut: 'unusual' }), CTX).likelihood).toBe(raglan.likelihood);
    expect(evaluateSize(garment({ ...IDEAL_LOW, chest: 47.5 }, { cut: 'unusual' }), CTX).verdict).toBe('skip');
  });
  test('no bands in settings means uncalibrated, not an invented default', () => {
    const e = evaluateSize(garment(IDEAL_LOW), { ...CTX, settings: { ...SETTINGS, bands: { low: null, medium: null } } });
    expect(e.calibrated).toBe(false);
    expect(e.score).toBeNull();
  });
});

describe('evidence quality is separate from coverage', () => {
  test('full coverage from typed-in numbers is not high evidence', () => {
    const e = evaluateSize(garment({}, { measurements: measures(IDEAL_LOW, { reliability: 'manual' }) }), CTX);
    expect(e.coverage).toBe(100);
    expect(e.evidence.level).toBe('medium');
  });
  test('unstated methods lower evidence to low', () => {
    const e = evaluateSize(garment({}, { measurements: measures(IDEAL_LOW, { method: 'unstated', reliability: 'manual' }) }), CTX);
    expect(e.evidence.level).toBe('low');
    expect(e.verdict).toBe('try_first');
  });
  test('an open conflict is named', () => {
    const e = evaluateSize(garment(IDEAL_LOW, { conflicts: ['collar'] }), CTX);
    expect(e.evidence.level).not.toBe('high');
    expect(e.evidence.reasons.join(' ')).toMatch(/collar/i);
  });
});

describe('personal references', () => {
  test('overall ratings are never copied into a prediction', () => {
    const g = garment({ ...IDEAL_LOW, waist: 48 });
    const lowered = { ...CTX, references: CTX.references.map((r) => ({ ...r, overall: 1 })) };
    expect(evaluateSize(g, lowered)).toEqual(evaluateSize(g, CTX));
  });
  test('the flared tee keeps its sleeve positives and still ranks below both favourites on the torso', () => {
    const torso = (g: typeof ALPHA) => evaluateSize(g, others(g.id)).scenarios[0]!.torsoScore!;
    expect(torso(GAMMA)).toBeLessThan(torso(ALPHA));
    expect(torso(GAMMA)).toBeLessThan(torso(BETA));
    const c = evaluateSize(GAMMA, others('EX-C'));
    const sleeves = c.scenarios[0]!.fields.filter((f) => f.field === 'sleeveLength' || f.field === 'sleeveOpening');
    expect(sleeves.map((f) => f.score)).toEqual([100, 100]);
    expect(c.positives.join(' ')).toMatch(/sleeve length/i);
    expect(c.flags.some((f) => f.code === 'poor_silhouette')).toBe(true);
  });
  test('the summary names the main compromise and avoids drape promises', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, waist: 49.5 }), CTX);
    expect(e.compromise).toMatch(/midsection/i);
    expect(e.compromise).toMatch(/2\.5 cm/);
    expect(`${e.summary} ${e.compromise}`).not.toMatch(/guarantee|perfect|will fit|probab|%/i);
  });
  test('text follows the chosen unit while numbers stay in cm', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, waist: 49.54 }), { ...CTX, unit: 'in' });
    expect(e.compromise).toMatch(/1 in/);
    expect(e.scenarios[0]!.fields.find((f) => f.field === 'waist')!.valueCm).toBe(49.54);
  });
  test('anatomical shoulder width never touches a garment result', () => {
    const anatomy = { ...CTX, body: { ...BODY, shoulderWidthAnatomicalCm: 46 } };
    expect(evaluateSize(BETA, anatomy)).toEqual(evaluateSize(BETA, CTX));
  });
});

test('unknown fabric is called unknown, not unrated', () => {
  const e = evaluateSize(garment(IDEAL_LOW, { stretch: 'unknown' }), CTX);
  expect(e.confidence.reasons.join(' ')).not.toMatch(/rated (no|only)/);
  expect(e.confidence.level).not.toBe('high');
});
