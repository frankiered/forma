import { describe, expect, test } from 'vitest';
import { evaluateSize, prepare } from '@/engine/evaluate';
import { reviewPrediction } from '@/engine/feedback';
import { rankSizes } from '@/engine/rank';
import { TOLERANCE, defaultSettings } from '@/engine/settings';
import type { BodyReference, EngineContext, GarmentField, GarmentInput, ReferenceGarment } from '@/engine/types';
import type { Expected, Guess } from '@/sizing/types';
import { LEARNED } from '@/sizing/model.generated';
import { CTX, IDEAL_LOW, REFS, garment, m, measures } from '../fixtures/garments';

// Every person, piece and chart here is invented.
type Values = Partial<Record<GarmentField, number>>;
const BODY: BodyReference = { fullChestCm: 100, naturalWaistCm: 84, trouserWaistCm: 86, seatCm: 99, neckCm: 39, shoulderWidthAnatomicalCm: 46, inseamCm: 80, heightCm: 180 };
const BY_BODY: EngineContext = { references: [], body: BODY, settings: defaultSettings };

const WHY: Record<Guess['from'], string> = { piece: 'its other sizes', derived: 'its chest', garment_chart: "Harbor's size chart", body_chart: "Harbor's size chart, with the usual room", label: 'what the label usually means' };
const SD: Record<Guess['from'], number> = { piece: 0.7, derived: 1.2, garment_chart: 1, body_chart: 2, label: 3 };
const guesses = (values: Values, from: Guess['from'], sd = SD[from]): Expected => Object.fromEntries(Object.entries(values).map(([k, cm]) => [k, { cm, sd, from, why: WHY[from] }]));

/** A medium of each garment and how much a size adds. An invented brand that cuts about as the middle of the brands in `src/sizing/model.generated.ts`. */
const TOPS: Record<string, [Values, Values]> = {
  tshirt: [{ shoulder: 46, chest: 54.5, waist: 52.5, hem: 53.5, frontLength: 70.5, sleeveLength: 23 }, { shoulder: 2, chest: 3, waist: 3, hem: 3, frontLength: 1.7, sleeveLength: 1 }],
  polo: [{ shoulder: 45.5, chest: 55, waist: 53, hem: 54, frontLength: 69.5, sleeveLength: 24 }, { shoulder: 2, chest: 3, waist: 3, hem: 3, frontLength: 1.7, sleeveLength: 1 }],
  shirt: [{ shoulder: 48, chest: 58, waist: 55, hem: 56, backLength: 75, sleeveLength: 64, neck: 40 }, { shoulder: 1.7, chest: 3, waist: 3, hem: 3, backLength: 1.5, sleeveLength: 1, neck: 1.5 }],
  knitwear: [{ shoulder: 47.5, chest: 57, waist: 49.5, hem: 46, frontLength: 68, sleeveLength: 61 }, { shoulder: 2, chest: 3, waist: 3, hem: 3, frontLength: 1.7, sleeveLength: 1 }],
  jacket: [{ shoulder: 49, chest: 60, waist: 56, hem: 57.5, backLength: 69.5, sleeveLength: 64 }, { shoulder: 2, chest: 3, waist: 3, hem: 3, backLength: 1.7, sleeveLength: 1 }],
};
const LETTERS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const WAISTS = ['28', '29', '30', '31', '32', '33', '34', '36', '38', '40', '42'];
const ON_LEGS = ['trousers', 'jeans', 'shorts'];
const legs = (inches: number): Values => ({ trouserWaistband: inches * 1.27 + 2.3, hip: 54.5 + (inches - 32) * 1.15, thigh: 33.5 + (inches - 32) * 0.6, frontRise: 29.5 + (inches - 32) * 0.25, inseam: 80 });
const GARMENTS = [...Object.keys(TOPS), ...ON_LEGS];
const sizesOf = (category: string): [string, Values][] => {
  if (ON_LEGS.includes(category)) return WAISTS.map((w) => [w, legs(Number(w))]);
  const [medium, step] = TOPS[category]!;
  return LETTERS.map((s, i) => [s, Object.fromEntries(Object.entries(medium).map(([f, cm]) => [f, cm + (i - 2) * step[f as GarmentField]!]))]);
};
const piece = (category: string, size: string, over: Partial<GarmentInput>): GarmentInput => ({ id: size, label: size, category, stretch: 'low', cut: 'standard', hemType: 'unknown', measurements: {}, conflicts: [], ...over });
const estimated = (category: string, from: Guess['from'], over: Partial<GarmentInput> = {}): GarmentInput[] => sizesOf(category).map(([s, v]) => piece(category, s, { expected: guesses(v, from), ...over }));
const measuredPiece = (category: string): GarmentInput[] => sizesOf(category).map(([s, v]) => piece(category, s, { measurements: measures(v as never) }));
type Ranked = ReturnType<typeof rankSizes>;
const of = (r: Ranked, id: string | null) => r.sizes.find((s) => s.id === id)!.evaluation;
const pick = (r: Ranked) => of(r, r.closest);

describe('every garment on every basis', () => {
  const BASES = [['garment_chart', 'size_chart'], ['body_chart', 'size_chart'], ['label', 'label'], ['piece', 'partly_measured']] as const;
  for (const category of GARMENTS) {
    test.each(BASES)(`${category} from %s is answered, and says what it rests on`, (from, basis) => {
      const r = rankSizes(estimated(category, from), BY_BODY);
      const e = pick(r);
      expect(e).toMatchObject({ verdict: 'try_first', basis, coverage: 0, score: null });
      expect(e.likelihood!).toBeGreaterThan(0.5);
      expect(r.provisional).toBe(true);
      // An estimate can rule a size out, and never makes a strong match.
      expect(r.sizes.map((s) => s.evaluation.verdict)).not.toContain('strong');
      expect(r.sizes.flatMap((s) => s.evaluation.risks).every((x) => !x.verified)).toBe(true);
      // Nothing pretends to be a measurement.
      for (const s of r.sizes) for (const text of s.evaluation.verdictReasons) expect(text).not.toMatch(/ is \d/);
      expect(e.verdictReasons.join(' ')).toContain(WHY[from]);
      expect(e.evidence.level).not.toBe('high');
    });
    test(`${category} with its own measurements is answered as measured`, () => {
      const e = pick(rankSizes(measuredPiece(category), BY_BODY));
      expect(e).toMatchObject({ verdict: 'try_first', basis: 'measured' });
      expect(e.likelihood!).toBeGreaterThan(0.8);
    });
  }
  test('the less is known, the closer the answer is to a toss-up', () => {
    for (const category of GARMENTS) {
      const [chart, body, label] = (['garment_chart', 'body_chart', 'label'] as const).map((from) => {
        const r = rankSizes(estimated(category, from), BY_BODY);
        return { best: pick(r).likelihood!, worst: Math.min(...r.sizes.map((s) => s.evaluation.likelihood!)) };
      });
      expect(chart!.best, category).toBeGreaterThan(body!.best);
      expect(body!.best, category).toBeGreaterThan(label!.best);
      expect(label!.worst, category).toBeGreaterThan(chart!.worst);
    }
  });
});

describe('the size a sensible tailor would pick', () => {
  const person = (chest: number, waist: number, trouserWaist: number, seat: number, neck: number, height: number): BodyReference => ({ fullChestCm: chest, naturalWaistCm: waist, trouserWaistCm: trouserWaist, seatCm: seat, neckCm: neck, heightCm: height });
  // The charts above are cut for a chest of 99.5 in M and about 6 cm more for each size, and trousers for the waist on the label.
  const PEOPLE: [string, BodyReference, string[], string[]][] = [
    ['slim', person(88, 72, 75, 90, 36, 178), ['XS'], ['29', '30']],
    ['lean', person(94, 78, 81, 95, 37.5, 175), ['S'], ['31', '32']],
    ['the invented person', BODY, ['M'], ['33', '34']],
    ['broad', person(108, 90, 92, 105, 41, 183), ['L', 'XL'], ['36']],
    ['large', person(118, 106, 108, 117, 44, 182), ['XXL'], ['42']],
  ];
  for (const from of ['garment_chart', 'body_chart', 'label'] as const) {
    test.each(PEOPLE)(`%s, from ${from}`, (_who, body, top, waist) => {
      for (const category of GARMENTS) expect(ON_LEGS.includes(category) ? waist : top, category).toContain(rankSizes(estimated(category, from), { ...BY_BODY, body }).closest);
    });
  }
  test('and the same when the pieces were measured', () => {
    for (const [who, body, top, waist] of PEOPLE) for (const category of GARMENTS) expect(ON_LEGS.includes(category) ? waist : top, `${who} ${category}`).toContain(rankSizes(measuredPiece(category), { ...BY_BODY, body }).closest);
  });
  test('a size that is far off is ruled out, also from a chart', () => {
    const small = of(rankSizes(estimated('shirt', 'garment_chart'), { ...BY_BODY, body: PEOPLE[4]![1] }), 'S');
    expect(small).toMatchObject({ verdict: 'skip', summary: 'Leave it.' });
    expect(small.verdictReasons[0]).toMatch(/^A small should be about \d+(\.5)? cm narrower /);
  });
});

describe('what the model calls plain is usual for the body it is for', () => {
  // The two are read from different pages. Were they apart, every piece would be said to be too wide or too narrow in the same place.
  const REFERENCE: EngineContext = { ...BY_BODY, body: { fullChestCm: 100, naturalWaistCm: 84, trouserWaistCm: 84, heightCm: 178 } };
  test.each(GARMENTS)('%s', (category) => {
    const lines = LEARNED.lines[category as keyof typeof LEARNED.lines];
    const long = ['shirt', 'knitwear', 'jacket'].includes(category);
    const plain = Object.fromEntries(Object.entries(lines).filter(([, l]) => l.pieces >= 20 && l.brands >= 5).map(([f, l]) => [f, l.at + (f === 'sleeveLength' && long ? l.add.long?.[0] ?? 0 : 0)]));
    const { judged } = evaluateSize(piece(category, '33', { expected: guesses(plain, 'garment_chart') }), REFERENCE);
    expect(judged.length).toBeGreaterThan(1);
    for (const f of judged) expect(f.distanceCm, `${f.field} ${f.cm}, wanted ${f.target.min} to ${f.target.max}`).toBeLessThan(1.5);
  });
  test('a letter on trousers goes with a drawstring, so their waistband may lie narrower than the body', () => {
    const band = (label: string) => evaluateSize(piece('trousers', label, { expected: guesses({ trouserWaistband: 40, hip: 54 }, 'garment_chart') }), BY_BODY);
    for (const label of ['M', 'Medium', 'X-Large', '2XL', 'M / Short']) expect(band(label).verdict, label).toBe('try_first');
    for (const label of ['32', '48', 'IT 48']) expect(band(label).verdict, label).toBe('skip');
  });
});

describe('wider is never likelier beyond the range', () => {
  const WIDTHS: GarmentField[] = ['shoulder', 'chest', 'waist', 'hem', 'trouserWaistband', 'hip', 'thigh', 'neck'];
  const CONTEXTS: [string, EngineContext][] = [['ranges', CTX], ['body', BY_BODY], ['usual size', { ...BY_BODY, body: { fullChestCm: null }, usualSize: 'M' }]];
  test.each(CONTEXTS)('%s', (_n, ctx) => {
    for (const category of GARMENTS) for (const fit of [null, 'slim', 'relaxed', 'oversized'] as const) for (const sd of [0.3, 1, 3, 6]) {
      const values = sizesOf(category)[2]![1];
      for (const field of WIDTHS.filter((f) => values[f] !== undefined)) {
        const at = (cm: number) => evaluateSize(piece(category, 'M', { fit, expected: { ...guesses(values, 'garment_chart'), [field]: { cm, sd, from: 'garment_chart', why: '' } } }), ctx);
        const target = at(values[field]!).judged.find((f) => f.field === field)?.target;
        if (!target) continue;
        const wider = [0, 0.5, 1, 2, 3, 5, 8, 13, 20].map((more) => at(target.max + more).likelihood!);
        const narrower = [0, 0.5, 1, 2, 3, 5, 8, 13].map((less) => at(target.min - less).likelihood!);
        for (const row of [wider, narrower]) row.slice(1).forEach((l, i) => expect(l, `${category} ${field} ${fit} ${sd}: ${row.join(' ')}`).toBeLessThanOrEqual(row[i]!));
      }
    }
  });
  test('the same for a tee that was measured in full', () => {
    const RANK = { strong: 3, try_first: 2, insufficient: 1, skip: 0 };
    let [before, order] = [1, 3];
    for (let chest = 52; chest <= 62; chest += 0.25) {
      const e = evaluateSize(garment({ ...IDEAL_LOW, chest }), CTX);
      expect(e.likelihood!, `chest ${chest}`).toBeLessThanOrEqual(before);
      expect(RANK[e.verdict], `chest ${chest}`).toBeLessThanOrEqual(order);
      [before, order] = [e.likelihood!, RANK[e.verdict]];
    }
  });
});

describe('measured numbers win', () => {
  test('an estimate changes nothing where the piece was measured', () => {
    expect(evaluateSize(garment(IDEAL_LOW, { expected: guesses({ ...IDEAL_LOW, chest: 70 }, 'label') }), CTX)).toEqual(evaluateSize(garment(IDEAL_LOW), CTX));
  });
  test('estimates fill the holes, and the hole is still named', () => {
    const e = evaluateSize(garment({ chest: 51 }, { expected: guesses({ ...IDEAL_LOW, chest: 70 }, 'garment_chart') }), CTX);
    expect(e).toMatchObject({ basis: 'partly_measured', verdict: 'try_first', coverage: 17, known: 100 });
    expect(e.judged.find((f) => f.field === 'chest')).toMatchObject({ cm: 51, from: 'measured' });
    expect(e.missingEvidence).toContain('Shoulder: worked out, not measured.');
  });
  test('a number that two sources disagree about gives way to the estimate', () => {
    const e = evaluateSize(garment({ ...IDEAL_LOW, chest: 58 }, { conflicts: ['chest'], expected: guesses({ chest: 51 }, 'garment_chart') }), CTX);
    expect(e.judged.find((f) => f.field === 'chest')).toMatchObject({ cm: 51, from: 'garment_chart' });
    expect(e.verdict).not.toBe('strong');
  });
  test('the brand’s chart is an estimate and not a measurement of this piece', () => {
    const e = evaluateSize(garment({}, { measurements: measures(IDEAL_LOW, { reliability: 'retailer_generic' }) }), CTX);
    expect(e).toMatchObject({ basis: 'size_chart', verdict: 'try_first', coverage: 0, score: null });
  });
  test('a piece without a hem is answered', () => {
    const { hem: _hem, ...rest } = IDEAL_LOW;
    expect(evaluateSize(garment(rest), CTX)).toMatchObject({ verdict: 'try_first', basis: 'measured' });
  });
});

describe('a collar that nobody measured', () => {
  const { collar, ...torso } = IDEAL_LOW;
  const tee = (over: Values, expected?: Values) => evaluateSize(garment(over, expected ? { expected: guesses(expected, 'garment_chart') } : {}), CTX);
  test('is left out when it is an estimate: not judged, not known and not missing', () => {
    const [far, near] = [10, collar].map((cm) => tee(torso, { collar: cm }));
    expect(far).toEqual(near);
    expect(far!.judged.map((f) => f.field)).not.toContain('collar');
    expect(far!.missingEvidence.join(' ')).not.toMatch(/collar/i);
    expect(far).toMatchObject({ basis: 'measured', coverage: 100, verdict: tee(torso).verdict });
    // The same for a chart of the brand, which is no measurement of this piece either.
    const chart = evaluateSize(garment({}, { measurements: { ...measures(torso), ...measures({ collar: 10 }, { reliability: 'retailer_generic' }) } }), CTX);
    expect(chart.judged.map((f) => f.field)).not.toContain('collar');
  });
  test('is still missing where there is not even an estimate, and says nothing on its own', () => {
    expect(tee(torso).missingEvidence.join(' ')).toMatch(/Collar/);
    expect(evaluateSize(piece('tshirt', 'M', { expected: guesses({ collar: 18 }, 'label') }), CTX)).toMatchObject({ verdict: 'insufficient', likelihood: null });
  });
  test('is judged as before when it was measured', () => {
    expect(tee(IDEAL_LOW).judged.map((f) => f.field)).toContain('collar');
    expect(tee({ ...torso, collar: 14 }, { collar }).likelihood!).toBeLessThan(tee(IDEAL_LOW).likelihood!);
  });
  test('the collar of a shirt is another number and is judged from an estimate too', () => {
    const shirt = (neck: number) => evaluateSize(piece('shirt', 'M', { expected: guesses({ chest: 58, neck }, 'garment_chart') }), BY_BODY);
    expect(shirt(40).judged.map((f) => f.field)).toContain('neck');
    expect(shirt(34).likelihood!).toBeLessThan(shirt(40).likelihood!);
  });
});

describe('a vague estimate', () => {
  // Every part but one is in the middle of its range and certain, so only that one moves the chance.
  const CERTAIN = evaluateSize(garment(IDEAL_LOW), CTX).judged;
  const rangeOf = (field: GarmentField) => CERTAIN.find((f) => f.field === field)!.target;
  /** Where the number does best: the middle of the range and its allowances. */
  const middle = (field: GarmentField) => {
    const [{ min, max }, give] = [rangeOf(field), TOLERANCE[field]!];
    return (min - give.below + max + Math.min(give.above, give.below + max - min)) / 2;
  };
  const without = (field: GarmentField) => Object.fromEntries(Object.entries(IDEAL_LOW).filter(([f]) => f !== field));
  const FIELDS: GarmentField[] = ['shoulder', 'chest', 'waist', 'hem', 'frontLength', 'sleeveLength', 'sleeveOpening'];
  test.each(FIELDS)('of the %s in the middle of the range never counts less than knowing nothing, and far outside it does', (field) => {
    const unknown = evaluateSize(garment(without(field)), CTX).likelihood!;
    const at = (cm: number, sd: number) => evaluateSize(garment(without(field), { expected: { [field]: { cm, sd, from: 'label', why: '' } } }), CTX);
    for (const sd of [0.3, 1, 2, 3, 5, 9]) expect(at(middle(field), sd).likelihood!, `sd ${sd}`).toBeGreaterThanOrEqual(unknown);
    for (const sd of [0.3, 1, 2, 3]) expect(at(middle(field) + 15, sd).likelihood!, `sd ${sd}`).toBeLessThan(unknown);
    // What the screens show of it stays the plain chance.
    expect(at(middle(field), 9).judged.find((f) => f.field === field)!.fits).toBeLessThan(0.5);
  });
  test('further outside only ever lowers the chance, however vague it is', () => {
    for (const field of FIELDS) for (const sd of [0.3, 1, 3, 5, 9]) for (const way of [1, -1]) {
      const row = Array.from({ length: 30 }, (_, i) => evaluateSize(piece('tshirt', 'M', { expected: { ...guesses(without(field), 'garment_chart'), [field]: { cm: (way > 0 ? rangeOf(field).max : rangeOf(field).min) + (way * i) / 2, sd, from: 'label', why: '' } } }), CTX).likelihood!);
      row.slice(1).forEach((l, i) => expect(l, `${field} ${sd} ${way}: ${row.join(' ')}`).toBeLessThanOrEqual(row[i]!));
    }
  });
  test('never makes a strong match, however well everything lies', () => {
    for (const sd of [0.1, 1, 9]) for (const from of ['piece', 'derived', 'garment_chart', 'body_chart', 'label'] as const) {
      expect(evaluateSize(garment({}, { expected: guesses(IDEAL_LOW, from, sd) }), CTX).verdict).toBe('try_first');
      expect(evaluateSize(garment(without('chest'), { expected: guesses(IDEAL_LOW, from, sd) }), CTX).verdict).toBe('try_first');
    }
  });
});

describe('what fits this person', () => {
  const owned = (category: string, id: string, values: Values, feedback: ReferenceGarment['feedback'] = {}, overall: number | null = 9): ReferenceGarment => ({ ...piece(category, id, { measurements: measures(values as never, { reliability: 'owner_measured' }) }), feedback, overall });
  const SHIRT: Values = { shoulder: 48, chest: 61, waist: 58, hem: 59, backLength: 77, sleeveLength: 66, neck: 41 };
  const chestOf = (ctx: EngineContext) => evaluateSize(estimated('shirt', 'body_chart')[2]!, ctx).judged.find((f) => f.field === 'chest')!.target;
  test('pieces of the same garment come first, then tees, then the body, then the usual size', () => {
    expect(chestOf({ ...CTX, body: BODY, references: [...REFS, owned('shirt', 'one', SHIRT), owned('shirt', 'two', SHIRT)] }).from).toBe('wardrobe');
    expect(chestOf({ ...CTX, body: BODY }).from).toBe('tees');
    expect(chestOf(BY_BODY).from).toBe('body');
    expect(chestOf({ ...BY_BODY, body: { fullChestCm: null }, usualSize: 'M' }).from).toBe('usual_size');
  });
  test('someone who likes their shirts roomy gets a larger one than their body alone says', () => {
    const likes = { ...BY_BODY, references: ['one', 'two', 'three'].map((id) => owned('shirt', id, SHIRT)) };
    expect(rankSizes(estimated('shirt', 'garment_chart'), BY_BODY).closest).toBe('M');
    expect(rankSizes(estimated('shirt', 'garment_chart'), likes).closest).toBe('L');
  });
  test('a piece that felt tight asks for more, one that felt loose for less', () => {
    const wanted = [-3, -2, -1, 0, 1, 2, 3].map((chest) => chestOf({ ...BY_BODY, references: [owned('shirt', 'one', SHIRT, { chest })] })).map((t) => t.min + t.max);
    expect(wanted).toEqual([...wanted].sort((a, b) => b - a));
    expect(new Set(wanted).size).toBe(7);
  });
  test('a strong match outside tees needs measured numbers and rated pieces of that garment', () => {
    const references = ['one', 'two', 'three'].map((id) => owned('shirt', id, SHIRT, { shoulders: 0, chest: 0, waist: 0 }));
    const shirt = piece('shirt', 'L', { measurements: measures(SHIRT as never) });
    expect(evaluateSize(shirt, { ...BY_BODY, references }).verdict).toBe('strong');
    expect(evaluateSize(shirt, BY_BODY).verdict).toBe('try_first');
    expect(evaluateSize({ ...shirt, stretch: 'unknown' }, { ...BY_BODY, references }).verdict).toBe('try_first');
    expect(evaluateSize(piece('shirt', 'L', { expected: guesses(SHIRT, 'piece', 0.3) }), { ...BY_BODY, references }).verdict).toBe('try_first');
  });
  test('a piece is not held against itself', () => {
    const mine = owned('shirt', 'M', { ...SHIRT, chest: 80 });
    expect(evaluateSize(mine, { ...BY_BODY, references: [mine] }).targetFrom).toBe('body');
  });
});

describe('a piece that is cut in its own way', () => {
  const cut = (by: number, over: Partial<GarmentInput>) => sizesOf('tshirt').map(([s, v]) => piece('tshirt', s, { expected: guesses({ ...v, shoulder: v.shoulder! + by / 2, chest: v.chest! + by, waist: v.waist! + by, hem: v.hem! + by }, 'garment_chart'), ...over }));
  test('an oversized one hears that it is cut wide on purpose, not that it is too wide', () => {
    const [plain, wide] = [rankSizes(cut(6, {}), BY_BODY), rankSizes(cut(6, { fit: 'oversized' }), { ...BY_BODY, usualSize: 'M' })];
    expect(of(plain, 'M').verdict).toBe('skip');
    expect(wide.closest).toBe('M');
    expect(of(wide, 'M').likelihood!).toBeGreaterThan(of(plain, 'M').likelihood! + 0.3);
    expect(of(wide, 'M').verdictReasons).toEqual(['Likely fits. It is cut wide on purpose, about 5 cm more in the chest than is usual for your build.', "Its chest should be about 61 cm, from Harbor's size chart."]);
    expect(of(wide, 'XXL').verdict).toBe('skip');
    expect(of(wide, 'XXL').verdictReasons[0]).toMatch(/^Even for a wide cut, size XXL should be about \d+(\.5)? cm too wide/);
  });
  test('cut wide on purpose never makes a small one fit', () => {
    for (const fit of [null, 'relaxed', 'oversized'] as const) expect(evaluateSize(piece('tshirt', 'S', { fit, expected: guesses({ chest: 45, shoulder: 45 }, 'garment_chart') }), BY_BODY).verdict, `${fit}`).toBe('skip');
  });
  test('a measured oversized tee is not turned down for what it is, unless it restricts', () => {
    const wide = { ...IDEAL_LOW, chest: 56, waist: 51, hem: 52, shoulder: 47 };
    expect(evaluateSize(garment(wide), CTX).verdict).toBe('skip');
    const e = evaluateSize(garment(wide, { fit: 'oversized' }), CTX);
    expect(e.verdict).toBe('try_first');
    expect(e.verdictReasons[0]).toContain('It is cut wide on purpose');
    expect(evaluateSize(garment({ ...wide, chest: 46 }, { fit: 'oversized' }), CTX).verdict).toBe('skip');
  });
  test('a slim one is held against slim ranges', () => {
    const [plain, slim] = [rankSizes(cut(-2, {}), BY_BODY), rankSizes(cut(-2, { fit: 'slim' }), BY_BODY)];
    expect(slim.closest).toBe('M');
    expect(of(slim, 'M').likelihood!).toBeGreaterThan(of(plain, 'M').likelihood!);
  });
  test('the store’s advice is said and not counted again, because the model counted it', () => {
    const [plain, advised] = [rankSizes(cut(0, { advice: 0 }), BY_BODY), rankSizes(cut(0, { advice: 1 }), BY_BODY)];
    expect(advised.closest).toBe(plain.closest);
    expect(of(advised, 'M').likelihood).toBe(of(plain, 'M').likelihood);
    expect(of(advised, 'M').verdictReasons).toContain('The store says to take a size up, which is already counted here.');
    expect(of(plain, 'M').verdictReasons.join(' ')).not.toMatch(/store says/);
  });
});

describe('a tee with long sleeves', () => {
  const { sleeveLength: _short, sleeveOpening: _opening, ...torso } = IDEAL_LOW;
  const WITH_ARM: EngineContext = { ...CTX, body: { ...BODY, sleeveCm: 86 } };
  const cuffed = (sleeveLength: number) => garment({ ...torso, sleeveLength, sleeveOpening: 10 });
  const sleeve = (g: GarmentInput, ctx = WITH_ARM) => evaluateSize(g, ctx).judged.find((f) => f.field === 'sleeveLength');
  test.each([
    ['measured', cuffed(63)], ['said by the name', garment(torso, { longSleeve: true })], ['worked out', garment(torso, { expected: guesses({ sleeveLength: 63 }, 'garment_chart') })],
  ])('leaves the sleeve out of the ranges, the coverage and the missing list when it is %s', (_n, g) => {
    const e = evaluateSize(g, WITH_ARM);
    expect(e).toMatchObject({ verdict: 'strong', score: 100, coverage: 100, calibrated: true });
    expect(e.scenarios[0]!.fields.map((f) => f.field)).not.toContain('sleeveLength');
    expect(e.missingEvidence.join(' ')).not.toMatch(/sleeve/i);
    expect(e.risks.map((r) => r.code)).not.toContain('opening_untested');
  });
  test('holds the sleeve against the arm', () => {
    expect(sleeve(cuffed(63))).toMatchObject({ direction: 'within', target: { from: 'body' } });
    const short = evaluateSize(cuffed(50), WITH_ARM);
    expect(short.verdict).toBe('try_first');
    expect(short.verdictReasons.join(' ')).toMatch(/shorter in the sleeves than is usual for your build/);
    expect(short.likelihood!).toBeLessThan(evaluateSize(cuffed(63), WITH_ARM).likelihood!);
  });
  test('says nothing about the sleeve where nobody knows the arm or the height', () => expect(sleeve(cuffed(63), CTX)).toBeUndefined());
  test('a polo does the same, and a short sleeve is judged as before', () => {
    const polo = evaluateSize({ ...cuffed(63), category: 'polo' }, WITH_ARM);
    expect(polo.missingEvidence.join(' ')).not.toMatch(/sleeve/i);
    expect(polo.judged.find((f) => f.field === 'sleeveLength')).toMatchObject({ direction: 'within' });
    expect(evaluateSize(garment({ ...IDEAL_LOW, sleeveLength: 30 }), CTX).scenarios[0]!.fields.map((f) => f.field)).toContain('sleeveLength');
  });
  test('is not compared by its sleeve with a short one', () => expect(evaluateSize(cuffed(63), CTX).nearest!.sharedFields).not.toContain('sleeveLength'));
});

describe('nearly the same', () => {
  const two = (...chests: number[]) => chests.map((chest, i) => piece('tshirt', ['M', 'L'][i]!, { expected: guesses({ shoulder: 45, chest, waist: 51, hem: 52 }, 'body_chart') }));
  test('two sizes that the numbers cannot tell apart are both named, the trimmer first', () => {
    const r = rankSizes(two(53, 54.5), BY_BODY);
    expect(r.between).toEqual({ sizes: ['M', 'L'], text: 'Between M and L. The M is closer to the body, the L has more room.' });
    expect(r.notes).toContain(r.between!.text);
  });
  test('the size someone usually takes settles it, and nothing else', () => {
    for (const usualSize of ['M', 'l']) expect(rankSizes(two(53, 54.5), { ...BY_BODY, usualSize }).closest).toBe(usualSize.toUpperCase());
    expect(rankSizes(estimated('tshirt', 'garment_chart'), { ...BY_BODY, usualSize: 'XL' }).closest).toBe('M');
  });
  test('a clear answer names one size', () => expect(rankSizes(estimated('tshirt', 'garment_chart'), BY_BODY).between).toBeNull());
  test('two lengths of one waist differ only in the length', () => {
    const jeans = ['33x30', '33x32'].map((s, i) => piece('jeans', s, { expected: guesses({ ...legs(33), inseam: 78 + i * 3 }, 'body_chart') }));
    expect(rankSizes(jeans, { ...BY_BODY, body: { ...BODY, inseamCm: 80.5 } }).between).toEqual({ sizes: ['33x30', '33x32'], text: 'Between 33x30 and 33x32. Only the length differs, so take the one you usually wear.' });
  });
  test('two sizes that both hardly fit are no choice', () => expect(rankSizes(two(70, 71), BY_BODY).between).toBeNull());
});

describe('what stays', () => {
  test('insufficient is left for a piece or a person nobody knows anything about', () => {
    expect(evaluateSize(piece('shirt', 'One size', {}), BY_BODY)).toMatchObject({ verdict: 'insufficient', basis: null, likelihood: null, verdictReasons: ['Nothing here says how big this is.'] });
    expect(rankSizes([piece('shirt', 'One size', {})], BY_BODY)).toMatchObject({ closest: null, unranked: ['One size'], between: null });
    const nobody: EngineContext = { references: [], body: { fullChestCm: null }, settings: defaultSettings };
    const [shirt, tee] = ['shirt', 'tshirt'].map((c) => evaluateSize(estimated(c, 'body_chart')[2]!, nobody));
    expect(shirt).toMatchObject({ verdict: 'insufficient', likelihood: null, verdictReasons: [expect.stringContaining('Add your measurements under Profile')] });
    expect(tee).toMatchObject({ verdict: 'insufficient', verdictReasons: [expect.stringContaining('Trial ranges')] });
  });
  test('the same stored input gives the same answer, also after it was a file', () => {
    const asFile = <T>(x: T): T => JSON.parse(JSON.stringify(x));
    const ctx = { ...CTX, body: BODY, usualSize: 'M' };
    for (const category of GARMENTS) for (const g of [estimated(category, 'body_chart')[3]!, measuredPiece(category)[3]!]) {
      const before = JSON.stringify(g);
      const result = evaluateSize(g, ctx);
      expect(asFile(evaluateSize(asFile(g), asFile(ctx)))).toEqual(asFile(result));
      expect(JSON.stringify(g)).toBe(before);
    }
  });
  test('alone or in a list, a size gets the same answer', () => {
    const ctx = { ...CTX, body: BODY, usualSize: 'M' };
    for (const category of GARMENTS) for (const g of estimated(category, 'body_chart')) expect(of(rankSizes(estimated(category, 'body_chart'), ctx), g.id)).toEqual(evaluateSize(g, ctx));
  });
  test('no reason gives away a number of the body', () => {
    const odd: BodyReference = { fullChestCm: 101.7, naturalWaistCm: 83.3, trouserWaistCm: 87.7, seatCm: 98.9, neckCm: 38.3, shoulderWidthAnatomicalCm: 46.3, inseamCm: 80.3, heightCm: 179.3, sleeveCm: 86.3 };
    for (const category of GARMENTS) for (const s of rankSizes(estimated(category, 'body_chart'), { ...BY_BODY, body: odd }).sizes) {
      const { judged: _judged, nominalChestCm: _chest, ...said } = s.evaluation;
      for (const cm of Object.values(odd)) expect(JSON.stringify(said)).not.toContain(String(cm));
    }
  });
  test('words are plain and promise nothing', () => {
    for (const category of GARMENTS) for (const from of ['garment_chart', 'label'] as const) for (const s of rankSizes(estimated(category, from), BY_BODY).sizes) {
      const e = s.evaluation;
      for (const text of [...e.verdictReasons, e.summary, e.compromise]) {
        expect(text).not.toMatch(/guarantee|perfect|will fit|probab|%|undefined|NaN|—/i);
        expect(text).toMatch(/^[A-Z].*\.$/);
      }
      expect(e.verdictReasons.length).toBeLessThanOrEqual(3);
    }
  });
  test('where a number comes from goes on from the middle of the sentence', () => {
    const said = (why: string) => evaluateSize(piece('tshirt', 'M', { expected: { chest: { cm: 54, sd: 1, from: 'garment_chart', why } } }), BY_BODY).verdictReasons[0]!.replace(/^(?:Likely|May) fits?\. /, '');
    expect(said('What M usually means')).toBe('Its chest should be about 54 cm, from what M usually means.');
    expect(said('Harbor’s size chart.')).toBe('Its chest should be about 54 cm, from Harbor’s size chart.');
    expect(said('Worked out from how Harbor cuts the rest of it')).toBe('Its chest should be about 54 cm, worked out from how Harbor cuts the rest of it.');
    expect(said('')).toBe('Its chest should be about 54 cm.');
  });
  test('reasons follow the chosen unit', () => {
    expect(pick(rankSizes(estimated('tshirt', 'garment_chart'), { ...BY_BODY, unit: 'in' })).verdictReasons[0]).toBe("Likely fits. Its chest should be about 21.5 in, from Harbor's size chart.");
  });
  test('what was felt is set beside an estimate too, and an old prediction without one is still read', () => {
    const e = evaluateSize(estimated('jeans', 'garment_chart')[0]!, BY_BODY);
    expect(reviewPrediction(e, { waist: -2 })).toEqual([{ region: 'waist', predicted: 'tight', actual: 'tight', agrees: true }]);
    const { judged: _judged, ...old } = evaluateSize(garment(IDEAL_LOW), CTX);
    expect(reviewPrediction(old as typeof e, { chest: 0 })).toEqual([{ region: 'chest', predicted: 'fine', actual: 'fine', agrees: true }]);
  });
  test('a warning that rests on an estimate is never verified and rules nothing out alone', () => {
    const tight = (chest: number, from: Guess['from']) => evaluateSize(piece('tshirt', 'S', { expected: guesses({ ...IDEAL_LOW, chest }, from) }), CTX);
    expect(tight(46, 'body_chart').risks.find((r) => r.code === 'chest_tight')).toMatchObject({ verified: false, text: expect.stringContaining('should be about') });
    const doubtful = tight(47.5, 'label');
    expect(doubtful.risks.map((r) => r.code)).toContain('chest_tight');
    expect(doubtful.verdict).toBe('try_first');
  });
  test('odd numbers do not break the sum', () => {
    const chance = (chest: Partial<Guess>) => evaluateSize(piece('tshirt', 'M', { expected: { chest: { cm: 53, sd: 0, from: 'label', why: '', ...chest } } }), BY_BODY).likelihood;
    expect(chance({})).toBeGreaterThan(0);
    expect(chance({ cm: 0 })).toBeNull();
    expect(Number.isFinite(chance({ cm: 900 })!)).toBe(true);
    expect(evaluateSize(garment({}, { measurements: { chest: m(53, { method: 'stretched' }) } }), BY_BODY).verdict).toBe('insufficient');
  });
});

/** About 200 ms on the owner's computer and 400 on GitHub's. It is here to notice when ranking becomes several times slower. */
test('3,000 pieces with six sizes are ranked within a second', () => {
  const pieces = Array.from({ length: 3000 }, (_, n) => estimated(GARMENTS[n % GARMENTS.length]!, 'body_chart', { stretch: 'unknown' }).slice(0, 6));
  const ctx = { ...CTX, body: BODY };
  // The other tests run on the same machine at the same time, so it may try again until it was left alone once.
  let best = Infinity;
  for (let i = 0; i < 30 && best >= 1000; i++) {
    const ready = prepare(ctx);
    const start = performance.now();
    for (const p of pieces) rankSizes(p, ctx, ready);
    best = Math.min(best, performance.now() - start);
  }
  expect(best).toBeLessThan(1000);
}, 30_000);
