import { describe, expect, test } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { leaveOut, reportOn, trusted, trustOf } from '@/sizing/model.check';
import { chartBook, ready, type Chart } from '@/sizing/model.charts';
import { makeModel, type Measured, type ModelPiece } from '@/sizing/model.core';
import { readLabels } from '@/sizing/model.labels';
import { learn, type Sample } from '@/sizing/model.learn';
import { makeSizes } from '@/sizing/model.made';
import type { FitSigns, SizingChart } from '@/sizing/types';

/** Brands, charts and numbers are all invented. Without samples the model stands on its assumptions, so these tests do not change when the samples do. */
type Sizes = Record<string, SizingChart['sizes'][number]['is']>;
const chart = (sizes: Sizes, o: Partial<SizingChart> = {}): Chart => ready({
  brand: ['Northfold'], garments: ['tshirt'], of: 'garment', widths: 'flat', unit: 'cm', basis: 'published', source: { url: 'https://example.com/sizes', title: 'Size guide', readAt: '2026-12-01' },
  sizes: Object.entries(sizes).map(([size, is]) => ({ size, is })), ...o,
} as SizingChart, (field) => ['chest', 'hem', 'waist', 'thigh', 'trouserWaistband', 'hip', 'legOpening'].includes(field));
const signs = (o: Partial<FitSigns> = {}): FitSigns => ({ fit: null, cropped: false, advice: null, stretch: null, heard: [], ...o });
const piece = (o: Partial<ModelPiece> = {}): ModelPiece => ({ brand: 'Northfold', store: 'cornershop', category: 'tshirt', title: 'Plain Tee', sizes: ['S', 'M', 'L'], signs: signs(), measured: {}, bodyRanges: [], ...o });
const tape = (cm: number, o: Partial<Measured> = {}): Measured => ({ cm, landmark: 'similar', method: 'flat_retailer', reliability: 'retailer_product', ...o });
const modelOf = (charts: Chart[] = []) => makeModel(learn([], charts), charts);
const tee = (chest: number): Sizes => ({ S: { chest: chest - 3 }, M: { chest }, L: { chest: chest + 3 } });

describe('which chart of a brand speaks for a piece', () => {
  const chestOf = (charts: Chart[], o: Partial<ModelPiece> = {}) => modelOf(charts)(piece(o)).get('M')!.chest!;
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1.3);
  const body: Sizes = { S: { chest: 92 }, M: { chest: 100 }, L: { chest: 108 } };
  test('a brand that ends in an apostrophe and s gets no second one', () => {
    const why = (brand: string) => modelOf([chart(tee(55), { brand: [brand] })])(piece({ brand })).get('M')!.chest!.why;
    expect(why("Miller's")).toContain("Miller's garment chart");
    expect(why('Northfold')).toContain('Northfold’s garment chart');
  });

  test('a model is looked for in the name only, a cut also in what the store says about the fit', () => {
    const charts = [chart(tee(48), { fit: ['Slim fit'] }), chart(tee(62), { fit: ['Harbour'] }), chart(tee(55))];
    near(chestOf(charts, { title: 'Harbour Tee' }).cm, 62);
    near(chestOf(charts, { signs: signs({ heard: ['harbour'] }) }).cm, 55);
    near(chestOf(charts, { signs: signs({ fit: 'slim' }) }).cm, 48);
    near(chestOf(charts, { title: 'Slim Tee' }).cm, 48);
  });
  test('whole words, whatever the hyphen, the apostrophe, the case and the spaces', () => {
    const charts = [chart(tee(62), { fit: ["Men's 2-Ply"] }), chart(tee(50), { fit: ['Aden'] }), chart(tee(55))];
    for (const title of ['MEN\u2019S 2\u2011PLY tee', "Men's  2 \u2013 ply Tee", 'Mens 2-Ply']) near(chestOf(charts, { title }).cm, 62);
    near(chestOf(charts, { title: 'Adenium Tee' }).cm, 55);
  });
  test('the longest name wins, a name wins over a cut, and the store’s own chart over one for everybody', () => {
    const charts = [chart(tee(50), { fit: ['Riva Polo'] }), chart(tee(62), { fit: ['Long Sleeve Riva Polo'] }), chart(tee(44), { fit: ['slim'] })];
    near(chestOf(charts, { title: 'Long Sleeve Riva Polo', signs: signs({ fit: 'slim' }) }).cm, 62);
    near(chestOf(charts, { title: 'Riva Polo in Navy', signs: signs({ fit: 'slim' }) }).cm, 50);
    const stores = [chart(tee(50)), chart(tee(60), { stores: ['cornershop'] })];
    expect(chestOf(stores).cm).toBeGreaterThan(chestOf(stores, { store: 'elsewhere' }).cm + 5);
  });
  test('what the store’s chart leaves out comes from the brand’s own', () => {
    const own = chart({ M: { chest: 50, shoulder: 60, frontLength: 88 } });
    const m = modelOf([own, chart({ M: { chest: 60 } }, { stores: ['cornershop'] })])(piece()).get('M')!;
    near(m.chest!.cm, 60);
    expect(m.shoulder!.why).toBe('Northfold’s garment chart');
    expect(m.shoulder!.cm).toBeGreaterThan(56);
    expect(m.frontLength!.cm).toBeGreaterThan(82);
  });
  test('a chart without words is the last resort, and among equals the one that knows the size is taken', () => {
    const charts = [chart(tee(48), { fit: ['slim'] }), chart(tee(56))];
    near(chestOf(charts, { signs: signs({ fit: 'regular' }) }).cm, 56);
    const two = [chart({ 46: { chest: 70 }, 48: { chest: 72 } }), chart(tee(52))];
    near(chestOf(two).cm, 52);
    const also = [chart({}, { sizes: [{ size: '48', also: ['M'], is: { chest: 52 } }] })];
    near(chestOf(also).cm, 52);
  });
  test('a range is what the maker lets pass: its middle counts, and its width makes it less sure', () => {
    const [narrow, wide] = [[55, 55], [51, 59]].map((chest) => chestOf([chart({ M: { chest: chest as [number, number] } }, { fit: ['Harbour'] })], { title: 'Harbour Tee' }));
    near(narrow!.cm, wide!.cm);
    expect(wide!.sd).toBeGreaterThan(narrow!.sd + 0.8);
  });
  test('a chart of this model is surer than one of the garment, than the middle of a few pieces, than a size chart for bodies, than a label', () => {
    const errors = [
      chestOf([chart(tee(55), { fit: ['Harbour'] })], { title: 'Harbour Tee' }), chestOf([chart(tee(55))]), chestOf([chart(tee(55), { basis: 'sampled', pieces: 3 })]),
      chestOf([chart(body, { of: 'body', widths: 'around' })]), chestOf([]),
    ];
    expect(errors.map((e) => e.from)).toEqual(['garment_chart', 'garment_chart', 'garment_chart', 'body_chart', 'label']);
    expect(errors[0]!.sd).toBeLessThan(1.3);
    for (let i = 1; i < errors.length; i++) expect(errors[i]!.sd, `${i}`).toBeGreaterThanOrEqual(errors[i - 1]!.sd);
  });
  test('a size chart that one store shows for a brand is the brand’s elsewhere too, a little less sure, and only without a better one', () => {
    const copy = chart({ S: { chest: 100 }, M: { chest: 108 }, L: { chest: 116 } }, { of: 'body', widths: 'around', stores: ['cornershop'] });
    const own = chart(body, { of: 'body', widths: 'around' });
    const [here, elsewhere] = [chestOf([copy]), chestOf([copy], { store: 'elsewhere' })];
    expect([here.from, elsewhere.from]).toEqual(['body_chart', 'body_chart']);
    expect(elsewhere.cm).toBe(here.cm);
    expect(elsewhere.sd).toBeGreaterThan(here.sd);
    expect(here.sd).toBeGreaterThan(chestOf([own]).sd);
    // What an M means everywhere is learned from both, so the last tenths may move.
    expect(chestOf([copy, own], { store: 'elsewhere' }).cm).toBeCloseTo(chestOf([own]).cm, 0);
  });
  test('the chart of one model says a little about the brand’s other pieces, with a wider error', () => {
    const charts = [chart(tee(62), { fit: ['Harbour'] })];
    const [same, other, nobody] = [chestOf(charts, { title: 'Harbour Tee' }), chestOf(charts), chestOf([])];
    expect(other.cm).toBeGreaterThan(nobody.cm + 1);
    expect(other.cm).toBeLessThan(same.cm - 1);
    expect(other.sd).toBeGreaterThan(same.sd * 1.5);
  });
  test('a chart for one cut helps another cut of the same brand, with the usual difference between them', () => {
    const g = chestOf([chart(tee(60), { fit: ['slim'] })], { signs: signs({ fit: 'relaxed' }) });
    expect(g.cm).toBeGreaterThan(61);
    expect(g.from).toBe('garment_chart');
  });
  test('a kind of garment is not a model', () => {
    const g = chestOf([chart(tee(62), { fit: ['sweat', 'hooded', 'terry'], garments: ['knitwear'] })], { category: 'knitwear', title: 'Hooded Sweat' });
    expect(g.why).toBe('Northfold’s garment chart');
  });
  test('of a wide pair, the brand’s usual chart knows only the waist', () => {
    const jeans = chart({ 32: { trouserWaistband: 46, thigh: 25, legOpening: 14 } }, { garments: ['jeans'] });
    const at = (title: string) => modelOf([jeans])(piece({ category: 'jeans', title, sizes: ['32'] })).get('32')!;
    expect(at('Jeans').thigh!.why).toBe('Northfold’s garment chart');
    expect(at('Wide Leg Jeans').trouserWaistband!.why).toBe('Northfold’s garment chart');
    expect(at('Wide Leg Jeans').thigh!.why).not.toBe('Northfold’s garment chart');
  });
});

describe('the piece’s own numbers', () => {
  const at = modelOf();
  test('stay as they are, and the other sizes and fields follow them', () => {
    const r = at(piece({ measured: { M: { chest: tape(62) } } }));
    expect(r.get('M')!.chest).toMatchObject({ cm: 62, from: 'piece' });
    expect(r.get('L')!.chest!.from).toBe('derived');
    expect(r.get('L')!.chest!.cm).toBeGreaterThan(63);
    expect(r.get('S')!.chest!.cm).toBeLessThan(61);
    const without = at(piece()).get('M')!;
    expect(r.get('M')!.hem!.cm).toBeGreaterThan(without.hem!.cm + 2);
    expect(r.get('M')!.hem!.sd).toBeLessThan(without.hem!.sd);
    expect(r.get('M')!.hem!.why).toBe('Worked out from this piece’s chest');
  });
  test('the inseam comes from the full length and the rise', () => {
    const r = at(piece({ category: 'trousers', title: 'Chinos', sizes: ['32'], measured: { 32: { outseam: tape(106), frontRise: tape(28) } } })).get('32')!;
    expect(r.inseam).toMatchObject({ from: 'derived' });
    expect(r.inseam!.cm).toBeCloseTo(79.7, 5);
  });
  test('a number that the store prints on everything is less sure than one of this piece', () => {
    const [own, generic] = (['retailer_product', 'retailer_generic'] as const).map((reliability) => at(piece({ measured: { M: { chest: tape(60, { reliability }) } } })).get('M')!.chest!);
    expect(generic!.sd).toBeGreaterThan(own!.sd);
    expect([own!.from, generic!.from]).toEqual(['piece', 'garment_chart']);
  });
  test('a sleeve from the neck says something, and is not taken for one from the shoulder', () => {
    const r = at(piece({ category: 'shirt', title: 'Oxford Shirt', measured: { M: { sleeveLength: tape(88, { landmark: 'different' }), shoulder: tape(46) } } })).get('M')!;
    expect(r.sleeveLength!.from).not.toBe('piece');
    expect(Math.abs(r.sleeveLength!.cm - 65)).toBeLessThan(3);
  });
});

describe('what the words and the label say', () => {
  const at = modelOf();
  const chest = (o: Partial<ModelPiece>) => at(piece(o)).get('M')!.chest!;
  test('a piece that runs small is a step smaller than its label, once', () => {
    const plain = chest({});
    const small = chest({ signs: signs({ advice: 1 }) });
    expect(plain.cm - small.cm).toBeGreaterThan(2);
    expect(small.sd).toBeGreaterThan(plain.sd);
    expect(chest({ signs: signs({ advice: -1 }) }).cm).toBeGreaterThan(plain.cm + 2);
    expect(chest({ signs: signs({ fit: 'slim', advice: 1 }) })).toEqual(chest({ signs: signs({ fit: 'slim' }) }));
    expect(chest({ signs: signs({ fit: 'oversized', advice: -1 }) })).toEqual(chest({ signs: signs({ fit: 'oversized' }) }));
  });
  test('a coat is long, and a chore coat is a jacket', () => {
    const length = (title: string) => at(piece({ category: 'jacket', title })).get('M')!.backLength!.cm;
    expect(length('Wool Overcoat')).toBeGreaterThan(length('Trucker Jacket') + 15);
    expect(length('Canvas Chore Coat')).toBe(length('Trucker Jacket'));
  });
  test('sleeves are not guessed where the name leaves them open', () => {
    expect(at(piece({ category: 'polo', title: 'Merino Knit Polo' })).get('M')!.sleeveLength).toBeUndefined();
    expect(at(piece({ category: 'polo', title: 'Pique Polo' })).get('M')!.sleeveLength!.cm).toBeLessThan(35);
  });
  describe('an inseam', () => {
    const inseam = (o: Partial<ModelPiece>, charts: Chart[] = []) => { const p = piece({ category: 'shorts', title: 'Shorts', sizes: ['S', 'M'], ...o }); return modelOf(charts)(p).get(p.sizes[1] ?? p.sizes[0]!)!.inseam!; };
    test.each([['7" Trail Short', 17.78], ['Trail Short 7 inch', 17.78], ['5.5” Short', 13.97], ['7 1/2" Short', 19.05]])('is in the name: %s', (title, cm) => {
      expect(inseam({ title })).toMatchObject({ from: 'derived', sd: 1.5 });
      expect(inseam({ title }).cm).toBeCloseTo(cm, 5);
    });
    test('is in the text, when that says inseam and names one', () => {
      expect(inseam({ text: 'A light short with a 9 inch inseam.' }).cm).toBeCloseTo(22.86, 5);
      expect(inseam({ category: 'trousers', title: 'Jogger', text: 'Inseam: 29"' }).cm).toBeCloseTo(73.66, 5);
      for (const text of ['The model wears a 9 inch belt.', '7" inseam or 9" inseam']) expect(inseam({ text }).from).toBe('label');
    });
    test('in the label is believed before a chart, and the chart of the model before one for all sizes', () => {
      const charts = [chart({ S: { inseam: 24 }, M: { inseam: 25 }, 32: { trouserWaistband: 43, inseam: 86 } }, { garments: ['jeans', 'shorts'], fit: ['Harbour'] })];
      expect(inseam({ title: 'Harbour 7" Short' }, charts).cm).toBeCloseTo(25, 1);
      expect(inseam({ category: 'jeans', title: 'Harbour Jean', sizes: ['32'] }, charts).cm).toBeCloseTo(86, 1);
      expect(inseam({ category: 'jeans', title: 'Harbour Jean', sizes: ['32x30'] }, charts).cm).toBeCloseTo(76.2, 5);
      expect(inseam({ category: 'jeans', title: 'Harbour Selvedge Jeans (32W X 27L)', sizes: ['32'] }, charts).cm).toBeCloseTo(68.58, 5);
    });
  });
  test('numbers are read beside their neighbors', () => {
    const cm = (category: CategoryId, sizes: string[], one: string) => Math.round(readLabels(category, sizes).get(one)!.cm!);
    expect(cm('jacket', ['46', '48', '50', '52', '54'], '48')).toBe(96);
    expect(cm('jacket', ['50/40', '52/42'], '52/42')).toBe(104);
    expect(cm('jacket', ['36R', '38R', '40R'], '40R')).toBe(102);
    expect(cm('trousers', ['30', '32', '34'], '32')).toBe(81);
    expect(cm('trousers', ['46', '48', '50'], '48')).toBe(81);
    expect(cm('trousers', ['54/38', '56/40'], '56/40')).toBe(102);
    expect(readLabels('shirt', ['15/33', '15.5/34']).get('15.5/34')!.neckCm).toBeCloseTo(39.37, 5);
    expect(readLabels('shirt', ['39/15.5xSLIM', '40/15.75xSLIM']).get('40/15.75xSLIM')!.neckCm).toBe(40);
    expect(readLabels('tshirt', ['One of a kind']).get('One of a kind')).toBeNull();
  });
  test('something is said about any size that can be read, and never with a senseless error', () => {
    for (const category of ['tshirt', 'polo', 'shirt', 'knitwear', 'jacket', 'trousers', 'jeans', 'shorts'] as const) {
      const r = at(piece({ category, title: '', sizes: ['M', '32', 'no idea', '48'] }));
      expect(r.size).toBe(4);
      for (const e of r.values()) for (const g of Object.values(e)) { expect(g!.cm).toBeGreaterThan(0); expect(g!.sd).toBeGreaterThan(0.3); expect(g!.sd).toBeLessThan(20); }
      expect(Object.keys(r.get('M')!).length).toBeGreaterThan(3);
      // Nothing says how large that one is, so nothing is claimed.
      expect(r.get('no idea')).toEqual({});
    }
  });
});

describe('the sizes a brand makes', () => {
  const made = (charts: Chart[], o: Partial<ModelPiece> = {}) => makeSizes(chartBook(charts))(piece(o));
  const letters: Sizes = { XL: { chest: 64 }, S: { chest: 52 }, M: { chest: 56 }, L: { chest: 60 } };
  test('come from its garment chart before its size chart, smallest first, and are found again', () => {
    const charts = [chart({ 44: { chest: 88 }, 46: { chest: 92 }, 48: { chest: 96 } }, { of: 'body', widths: 'around' }), chart(letters)];
    expect(made(charts)).toEqual(['S', 'M', 'L', 'XL']);
    const r = modelOf(charts)(piece({ sizes: made(charts) }));
    expect([...r.values()].every((e) => e.chest!.from === 'garment_chart')).toBe(true);
    expect(made(charts, { brand: 'Nobody' })).toEqual([]);
  });
  test('without lengths, and at most twelve', () => {
    const long = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [[`${26 + i}x30`, { trouserWaistband: 33 + i }], [`${26 + i}x34`, { trouserWaistband: 33 + i }]]).flat()) as Sizes;
    expect(made([chart(long, { garments: ['jeans'] })], { category: 'jeans', title: 'Jeans' })).toEqual(['27', '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38']);
    expect(made([chart({ S: { chest: 50 }, M: { chest: 53 }, 'M Tall': { chest: 53 }, L: { chest: 56 }, LT: { chest: 56 } })])).toEqual(['S', 'M', 'L']);
  });
  test('of two systems, letters for tops and numbers for legs', () => {
    const garments: CategoryId[] = ['tshirt', 'trousers'];
    const both = chart({}, { of: 'body', widths: 'around', garments, sizes: [['46', 'S', 88, 78], ['48', 'M', 96, 84], ['50', 'L', 104, 90]].map(([size, also, chest, waist]) => ({ size: String(size), also: [String(also)], is: { chest: Number(chest), waist: Number(waist) } })) });
    expect(made([both])).toEqual(['S', 'M', 'L']);
    expect(made([both], { category: 'trousers', title: 'Chinos' })).toEqual(['46', '48', '50']);
  });
  test('a chart with one size is not a range', () => {
    expect(made([chart({ M: { chest: 55 } })])).toEqual([]);
  });
});

/** The same numbers on every run. */
function dice(seed: number) {
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return { next, normal: () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next()) };
}
describe('the errors are honest', () => {
  const BRAND = 2.4, PIECE = 1.6;
  const { next, normal } = dice(20261217);
  const samples: Sample[] = Array.from({ length: 30 }, (_, b) => {
    const off = { chest: normal() * BRAND, frontLength: normal() * 1.5 };
    return Array.from({ length: 9 }, (__, i): Sample => {
      const fit = (['slim', 'regular', 'relaxed'] as const)[Math.floor(next() * 3)]!;
      const own = normal() * PIECE;
      const wide = { slim: -3, regular: 0, relaxed: 4 }[fit];
      return {
        brand: `Invented ${b}`, store: 'cornershop', category: 'tshirt', title: `Tee ${i}`, signs: signs({ fit }),
        sizes: [['S', 94], ['M', 100], ['L', 106]].map(([size, body]) => ({ size: String(size), is: { chest: 55 + wide + off.chest + own + (Number(body) - 100) * 0.5 + normal() * 0.3, hem: 54 + wide + off.chest + own * 0.9 + (Number(body) - 100) * 0.5 + normal() * 0.8, frontLength: 72 + off.frontLength + normal() } })),
      };
    });
  }).flat();

  test('two thirds of the truths are inside one error, for brands the model has never seen', () => {
    const by = new Map(reportOn(trusted(leaveOut(samples, [])), (m) => `${m.asked} ${m.field}`).map((r) => [r.key, r]));
    for (const key of ['label chest', 'label frontLength', 'from one size chest', 'from the chest or waist hem']) {
      const r = by.get(key)!;
      expect(r.inside, key).toBeGreaterThan(0.56);
      expect(r.inside, key).toBeLessThan(0.82);
      expect(Math.abs(r.bias), key).toBeLessThan(0.9);
    }
    // The more is known, the less it is off.
    const off = ['label chest', 'from the chest or waist hem', 'from one size chest'].map((k) => by.get(k)!.typical);
    expect([...off].sort((a, b) => b - a)).toEqual(off);
    expect(off[0]!).toBeLessThan(3.8);
  }, 60_000);
  test('it finds what went into the numbers', () => {
    const line = learn(samples, [], ['tshirt']).lines.tshirt.chest!;
    expect(line.add.relaxed![0] - line.add.slim![0]).toBeGreaterThan(5.5);
    expect(line.add.relaxed![0] - line.add.slim![0]).toBeLessThan(8.5);
    expect(line.brand).toBeGreaterThan(1.6);
    expect(line.brand).toBeLessThan(3.2);
    expect(line.piece).toBeGreaterThan(1.2);
    expect(line.piece).toBeLessThan(2);
  });
  test('errors that are too small are made larger, and the other way around', () => {
    const misses = leaveOut(samples.slice(0, 90), []).filter((m) => m.asked === 'label').map((m, i) => ({ ...m, sd: 1, off: (i % 2 ? 1 : -1) * 2 }));
    expect(trustOf(misses).label!.all).toBeGreaterThan(1.4);
    expect(trustOf(misses.map((m) => ({ ...m, off: 0.6 }))).label!.all).toBeLessThan(0.8);
  }, 60_000);
});
