import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import example from '../../../seed/example-seed.json';
import type { Db } from '@/server/db/db';
import { analysisView, evaluateProduct, guidanceFor } from '@/server/services/analysis';
import { createBody, getBody, listBodies, updateBody } from '@/server/services/body';
import { createGarment, getGarment, listGarments, logWear, removeGarment, toReference, updateGarment } from '@/server/services/garments';
import { addToWardrobe, listOutcomes, logOutcome, outcomeReportOf, outcomeView } from '@/server/services/outcomes';
import { getPrediction, predict, scoring } from '@/server/services/predictions';
import { createProduct, getProduct, saveImported, setMeasurements, startingSize, updateProduct } from '@/server/services/products';
import { listSaved, refreshSaved, saveItem, updateSaved } from '@/server/services/saved';
import { importSeed } from '@/server/services/seed';
import { currentSettings, decideSuggestion, getPreferences, openSuggestions, saveSettings, settingsHistory, undoSettings, updatePreferences } from '@/server/services/settings';
import { openTestDatabase, type Person, type TestDatabase } from './support/database';
import { IDEAL, entry, measured, page, row, rows, tee } from './support/things';

let database: TestDatabase;
let me: Person;
beforeAll(async () => { database = await openTestDatabase(); }, 60_000);
afterAll(() => database.close());
// A new person has an empty account, so one database serves every test.
beforeEach(async () => { me = await database.person(); });

const seeded = (work: (db: Db) => Promise<void>) => me.run(async (db) => {
  await importSeed(db, example);
  await work(db);
});
const body = async (db: Db) => (await listBodies(db))[0]!;
const save = (db: Db, productId: string, colour = '') => saveItem(db, { productId, size: 'M', colour, note: '' });
const edit = async (db: Db, id: string, patch: object) => updateProduct(db, id, { version: (await getProduct(db, id)).version, ...patch });
const predictionOf = async (db: Db, savedId: string) => (await db.query<{ prediction_id: string }>('select prediction_id from saved_items where id = $1', [savedId]))[0]!.prediction_id;

describe('seed', () => {
  test('loads the body, garments and calibration', () => me.run(async (db) => {
    expect(await importSeed(db, example)).toEqual({ added: 5, skipped: 0 });
    expect(await listGarments(db)).toHaveLength(3);
    expect((await body(db)).data.values.fullChest).toBe(96);
    expect((await currentSettings(db)).settings.bands.low!.waist).toEqual({ min: 44.5, max: 47 });
    expect(await getPreferences(db)).toMatchObject({ usualSize: 'M', country: 'US' });
  }));
  test('unknown sections stay unknown, not zero', () => seeded(async (db) => {
    const { data } = await body(db);
    expect(data.unknown).toContain('Example unknown section');
    expect(Object.values(data.values)).not.toContain(0);
  }));
  test('running again never duplicates, overwrites edits or restores deletions', () => seeded(async (db) => {
    const [a, b] = await listGarments(db);
    await updateGarment(db, a!.id, { version: a!.version, notes: 'My edit', overall: 3 });
    await removeGarment(db, b!.id);
    const mine = await body(db);
    await updateBody(db, mine.id, { version: mine.version, data: { ...mine.data, values: { ...mine.data.values, fullChest: 97 } } });
    await saveSettings(db, { ...(await currentSettings(db)).settings, strongScore: 90 }, 'Stricter');

    expect(await importSeed(db, example)).toEqual({ added: 0, skipped: 5 });
    expect(await listGarments(db)).toHaveLength(2);
    expect(await getGarment(db, a!.id)).toMatchObject({ notes: 'My edit', overall: 3 });
    expect((await body(db)).data.values.fullChest).toBe(97);
    expect((await currentSettings(db)).settings.strongScore).toBe(90);
  }));
  test('a malformed seed is refused whole', async () => {
    const bad = structuredClone(example) as unknown as { garments: { measurements: Record<string, unknown> }[] };
    bad.garments[2]!.measurements.chest = 'wide';
    await expect(me.run((db) => importSeed(db, bad))).rejects.toThrow(/chest/i);
    expect(await me.run(listGarments)).toEqual([]);
  });
  test('only goes into an empty account', async () => {
    await me.run((db) => createGarment(db, { name: 'Already here', category: 'tshirt' }));
    await expect(me.run((db) => importSeed(db, example))).rejects.toThrow(/empty account/i);
    expect(await me.run(listGarments)).toHaveLength(1);
  });
});

describe('body snapshots', () => {
  test('a new dated snapshot leaves the old one in place', () => seeded(async (db) => {
    const old = await body(db);
    await createBody(db, { label: 'Spring', measuredOn: '2026-04-01', notes: '', data: { ...old.data, values: { ...old.data.values, fullChest: 98, neck: null } } });
    expect(await listBodies(db)).toHaveLength(2);
    expect((await body(db)).data.values).toMatchObject({ fullChest: 98, neck: null });
    expect((await getBody(db, old.id)).data.values.fullChest).toBe(96);
  }));
  test('an undated snapshot never replaces a dated one', () => seeded(async (db) => {
    const old = await body(db);
    await createBody(db, { label: 'No date', measuredOn: null, notes: '', data: old.data });
    expect((await body(db)).id).toBe(old.id);
  }));
});

describe('settings history', () => {
  test('keeps every version and undo walks back', () => seeded(async (db) => {
    const start = await currentSettings(db);
    await saveSettings(db, { ...start.settings, strongScore: 88 }, 'One');
    await saveSettings(db, { ...start.settings, strongScore: 91 }, 'Two');
    expect((await undoSettings(db)).settings.strongScore).toBe(88);
    expect((await undoSettings(db)).settings.strongScore).toBe(85);
    const history = await settingsHistory(db);
    expect(history).toHaveLength(start.number + 4);
    expect(history.map((v) => v.reason)).toContain('Two');
  }));
  test('invalid settings are refused', () => seeded(async (db) => {
    const { settings } = await currentSettings(db);
    await expect(saveSettings(db, { ...settings, bands: { ...settings.bands, low: { ...settings.bands.low!, chest: { min: 60, max: 50 } } } }, 'Bad')).rejects.toThrow();
  }));
  test('there is nothing before the first version', () => me.run(async (db) => {
    expect(await currentSettings(db)).toMatchObject({ number: 1, parent: null });
    await expect(undoSettings(db)).rejects.toThrow(/nothing earlier/i);
  }));
  test('a change made from an older version is answered with the newer one', () => seeded(async (db) => {
    const { number, settings } = await currentSettings(db);
    await saveSettings(db, { ...settings, strongScore: 88 }, 'One', number);
    await expect(saveSettings(db, { ...settings, strongScore: 70 }, 'Late', number)).rejects.toMatchObject({ code: 'conflict', more: { current: { version: number + 1, settings: { strongScore: 88 } } } });
  }));
  test('preferences work the same way', () => me.run(async (db) => {
    expect(await updatePreferences(db, { version: 0, usualSize: 'L' })).toMatchObject({ version: 1, usualSize: 'L', unit: 'cm' });
    await expect(updatePreferences(db, { version: 0, usualSize: 'S' })).rejects.toMatchObject({ code: 'conflict', more: { current: { version: 1, usualSize: 'L' } } });
  }));
});

describe('products', () => {
  test('keeps original value, unit and source, and converts once', () => me.run(async (db) => {
    const p = await createProduct(db, { title: 'Inches', category: 'tshirt' });
    const [m] = (await setMeasurements(db, p.id, [{ size: 'M', field: 'chest', value: 40, unit: 'in', loop: true, method: 'unstated', landmark: 'unknown' }])).measurements;
    expect(m!.cm).toBeCloseTo(50.8, 6);
    expect(m).toMatchObject({ originalValue: 40, originalUnit: 'in', method: 'circumference_halved', origin: 'manual' });
  }));
  test('refuses to halve a shoulder', () => me.run(async (db) => {
    const p = await createProduct(db, { title: 'Wrong', category: 'tshirt' });
    await expect(setMeasurements(db, p.id, [{ size: 'M', field: 'shoulder', value: 90, unit: 'cm', loop: true }])).rejects.toThrow(/shoulder/i);
  }));
  test('importing again refreshes the store data and keeps your corrections', () => seeded(async (db) => {
    const id = await saveImported(db, page());
    await setMeasurements(db, id, rows('M', { chest: 51.2, waist: 46 }));
    await edit(db, id, { stretch: 'low', hemType: 'curved', notes: 'Mine' });
    const sale = page({ variants: [{ ...page().variants[0]!, price: 35, availability: 'out_of_stock' }], fetchedAt: '2026-01-05T00:00:00.000Z' });
    expect(await saveImported(db, sale)).toBe(id);
    const p = await getProduct(db, id);
    expect(p.variants).toHaveLength(1);
    expect(p.variants[0]).toMatchObject({ price: 35, availability: 'out_of_stock' });
    expect(p).toMatchObject({ stretch: 'low', hemType: 'curved', notes: 'Mine', fetchedAt: '2026-01-05T00:00:00.000Z' });
    expect(p.resolved.M!.measurements.chest!.cm).toBe(51.2);
    expect(p.resolved.M!.measurements.waist!.cm).toBe(46);
  }));
  test('a page read without its size table does not wipe the numbers found before', () => me.run(async (db) => {
    const id = await saveImported(db, page());
    await saveImported(db, page({ measurements: [], variants: [] }));
    const p = await getProduct(db, id);
    expect(p.measurements).toHaveLength(2);
    expect(p.variants).toHaveLength(2);
  }));
  test('a disagreement is shown, and an even one stays open until you choose', () => me.run(async (db) => {
    const id = await saveImported(db, page({ measurements: [measured('chest', 50), measured('chest', 54)] }));
    const before = await getProduct(db, id);
    expect(before.resolved.M!.conflicts).toEqual(['chest']);
    expect(before.resolved.M!.disagreements[0]).toMatchObject({ field: 'chest', settled: false });
    const after = await edit(db, id, { chooseMeasurementId: before.measurements.find((r) => r.cm === 54)!.id });
    expect(after.resolved.M!.conflicts).toEqual([]);
    expect(after.resolved.M!.measurements.chest!.cm).toBe(54);
    expect(after.resolved.M!.disagreements[0]!.settled).toBe(true);
    // The page says the same thing next time, so the choice still stands.
    await saveImported(db, page({ measurements: [measured('chest', 50), measured('chest', 54)], fetchedAt: '2026-01-09T00:00:00.000Z' }));
    expect((await getProduct(db, id)).resolved.M!.measurements.chest!.cm).toBe(54);
  }));
  test('a body chart gives an estimate that says so, and never a score or a strong match', () => seeded(async (db) => {
    const id = await saveImported(db, page({ measurements: [], bodyRanges: [{ size: 'M', measure: 'chest', minCm: 94, maxCm: 99, original: '37-39 in' }] }));
    const [p, ctx] = [await getProduct(db, id), await scoring(db)];
    const e = evaluateProduct(p, ctx);
    expect(guidanceFor(p, ctx)).toMatch(/\bM\b/);
    const all = e.sizes.map((s) => e.of(s)!);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((s) => s.score === null && s.verdict !== 'strong' && s.basis === 'size_chart' && s.likelihood !== null)).toBe(true);
    const view = analysisView(p, ctx).sizes[0]!;
    expect(view.fields.find((f) => f.field === 'chest')).toMatchObject({ cm: null, estimate: { cm: expect.any(Number), sd: expect.any(Number) } });
  }));
  test('two lengths are two sizes, and a plain chart speaks for the regular one only', () => me.run(async (db) => {
    const variant = page().variants[0]!;
    const id = await saveImported(db, page({ variants: ['Short', 'Regular'].map((length) => ({ ...variant, length })) }));
    const p = await getProduct(db, id);
    expect(p.sizes).toEqual(['M Regular', 'M Short']);
    expect(p.resolved['M Regular']!.measurements.chest!.cm).toBe(50);
    expect(p.resolved['M Short']!.measurements).toEqual({});
  }));
  test('the same facts always give the same scores', () => seeded(async (db) => {
    const id = await tee(db, 'Same', { ...IDEAL, waist: 48 });
    const again = async () => JSON.stringify(evaluateProduct(await getProduct(db, id), await scoring(db)).of('M'));
    expect(await again()).toBe(await again());
    const [one, two] = [await predict(db, id, 'M'), await predict(db, id, 'M')];
    expect(two.result).toEqual(one.result);
    expect(two.input).toEqual(one.input);
  }));
});

describe('corrections', () => {
  test('a number typed after choosing a page number is the one in use', () => me.run(async (db) => {
    const id = await saveImported(db, page({ measurements: [measured('chest', 50), measured('chest', 53)] }));
    const pick = async (cm: number) => edit(db, id, { chooseMeasurementId: (await getProduct(db, id)).measurements.find((m) => m.cm === cm)!.id });
    expect((await pick(53)).resolved.M!.measurements.chest!.cm).toBe(53);
    expect((await setMeasurements(db, id, [row('M', 'chest', 51)])).resolved.M!.measurements.chest!.cm).toBe(51);
    // Choosing again afterwards still works.
    expect((await pick(50)).resolved.M!.measurements.chest!.cm).toBe(50);
  }));
  test('an empty value removes your own number and brings the page back', () => me.run(async (db) => {
    const id = await saveImported(db, page());
    await setMeasurements(db, id, [row('M', 'chest', 51)]);
    expect((await setMeasurements(db, id, [{ ...row('M', 'chest', 1), value: null }])).resolved.M!.measurements.chest!.cm).toBe(50);
  }));
  test('a link typed with tracking still belongs to the same product on import', () => me.run(async (db) => {
    const p = await createProduct(db, { title: 'Mine', url: 'https://shop.example/tee?utm_source=mail#top' });
    await setMeasurements(db, p.id, [row('M', 'chest', 51)]);
    expect(await saveImported(db, page())).toBe(p.id);
    expect((await getProduct(db, p.id)).title).toBe('Mine');
  }));
  test('rows a category has no place for are reported, and the rest are kept', () => me.run(async (db) => {
    const p = await createProduct(db, { title: 'Polo', category: 'polo' });
    await expect(setMeasurements(db, p.id, [row('M', 'chest', 51), row('M', 'armhole', 23)])).rejects.toThrow(/not a measurement/i);
    const after = await setMeasurements(db, p.id, [row('M', 'chest', 51, { origin: 'paste' }), row('M', 'armhole', 23, { origin: 'paste' })]);
    expect(after.measurements.map((m) => m.field)).toEqual(['chest']);
  }));
});

describe('predictions and outcomes', () => {
  test('a prediction never changes, even when settings do', async () => {
    const { id, before } = await me.run(async (db) => {
      await importSeed(db, example);
      const productId = await tee(db);
      const p = await predict(db, productId, 'M');
      const kept = await getPrediction(db, p.id);
      await saveSettings(db, { ...(await currentSettings(db)).settings, strongScore: 99 }, 'Later');
      await setMeasurements(db, productId, rows('M', { waist: 60 }));
      return { id: p.id, before: kept };
    });
    expect(await me.run((db) => getPrediction(db, id))).toEqual(before);
    await expect(database.admin.query("update app.predictions set size = 'L'")).rejects.toThrow(/cannot be changed/);
  });
  test('saving twice keeps one entry and the first prediction', () => seeded(async (db) => {
    const id = await tee(db);
    const first = await save(db, id);
    const kept = await predictionOf(db, first.id);
    expect((await save(db, id)).id).toBe(first.id);
    expect(await listSaved(db)).toHaveLength(1);
    expect(await predictionOf(db, first.id)).toBe(kept);
  }));
  test('another size of a saved tee gets its own prediction, and never doubles one you have', () => seeded(async (db) => {
    const id = await tee(db);
    await setMeasurements(db, id, rows('L', { ...IDEAL, chest: 55 }));
    const [m, l] = [await save(db, id), await saveItem(db, { productId: id, size: 'L', colour: '', note: '' })];
    await expect(updateSaved(db, m.id, { version: m.version, size: 'L' })).rejects.toThrow(/already saved/i);
    const moved = await updateSaved(db, l.id, { version: l.version, size: 'L', colour: 'Navy' });
    expect(moved).toMatchObject({ size: 'L', colour: 'Navy' });
    expect((await getPrediction(db, await predictionOf(db, l.id)))!.colour).toBe('Navy');
    await expect(updateSaved(db, l.id, { version: l.version, note: 'Late' })).rejects.toMatchObject({ code: 'conflict' });
  }));
  test('an outcome sits beside the prediction and can become an owned tee', () => seeded(async (db) => {
    const id = await tee(db, 'Keeper', { ...IDEAL, waist: 48 });
    const saved = await save(db, id, 'Navy');
    const o = await logOutcome(db, entry(id, { colour: 'Navy', ratings: { waist: 1, chest: 0 }, overall: 8, movement: 'Reached fine', rideUp: 1 }));
    expect(o).toMatchObject({ predictionId: await predictionOf(db, saved.id), predictedFirst: true });
    expect(outcomeView((await listOutcomes(db))[0]!).review.map((r) => [r.region, r.agrees])).toEqual([['chest', true], ['waist', true]]);
    const g = await addToWardrobe(db, o.id);
    expect((await addToWardrobe(db, o.id)).id).toBe(g.id);
    expect(toReference(g).feedback.waist).toBe(1);
    expect(await outcomeReportOf(db)).toMatchObject({ unseen: 1, regionsChecked: 2, regionsAgreed: 2 });
    // Removing it from the wardrobe lets you add it again.
    await removeGarment(db, g.id);
    expect((await addToWardrobe(db, o.id)).id).not.toBe(g.id);
  }));
  test('an outcome without an earlier prediction is not used to judge the engine', () => seeded(async (db) => {
    const o = await logOutcome(db, entry(await tee(db), { decision: 'returned', ratings: { waist: -1 } }));
    expect(o.predictedFirst).toBe(false);
    expect((await outcomeReportOf(db)).unseen).toBe(0);
  }));
});

describe('logging a tee', () => {
  test('uses the numbers the page shows, not a prediction made before they existed', () => seeded(async (db) => {
    const id = await tee(db, 'Late chart', null);
    await setMeasurements(db, id, [row('M', 'sleeveLength', 20.5)]);
    await save(db, id);
    await setMeasurements(db, id, rows('M', IDEAL));
    const o = await logOutcome(db, entry(id, { ratings: { chest: 0 } }));
    expect(o.prediction.result.verdict).toBe('strong');
    expect(o.predictedFirst).toBe(false);
    expect(Object.keys((await addToWardrobe(db, o.id)).measurements)).toHaveLength(8);
  }));
  test('a saved size gets a fresh prediction when its numbers change, and the old one stays', () => seeded(async (db) => {
    const id = await tee(db, 'Short', { sleeveLength: 20.5 });
    const first = await save(db, id, 'Navy');
    const old = await predictionOf(db, first.id);
    await setMeasurements(db, id, rows('M', IDEAL));
    await refreshSaved(db, id);
    expect((await listSaved(db))[0]!.id).toBe(first.id);
    const now = await predictionOf(db, first.id);
    expect(now).not.toBe(old);
    expect(await db.query('select 1 from predictions')).toHaveLength(2);
    await refreshSaved(db, id);
    expect(await predictionOf(db, first.id)).toBe(now);
    expect((await logOutcome(db, entry(id))).predictedFirst).toBe(true);
  }));
  test('keeps the color that was logged', () => seeded(async (db) => {
    const id = await saveImported(db, page());
    await save(db, id, 'White');
    const o = await logOutcome(db, entry(id, { colour: 'Navy' }));
    expect(o.colour).toBe('Navy');
    expect((await addToWardrobe(db, o.id)).colour).toBe('Navy');
  }));
  test('logging one tee again never makes it an unseen tee', () => seeded(async (db) => {
    const id = await tee(db, 'Again');
    for (const d of ['2026-03-01', '2026-03-05', '2026-03-09']) await logOutcome(db, entry(id, { happenedOn: d, ratings: { chest: 0 } }));
    expect((await outcomeReportOf(db)).unseen).toBe(0);
  }));
  test('a tee predicted first counts once, with its latest rating for each part', () => seeded(async (db) => {
    const id = await tee(db, 'Once');
    await predict(db, id, 'M');
    await logOutcome(db, entry(id, { decision: 'ordered' }));
    await logOutcome(db, entry(id, { happenedOn: '2026-03-04', ratings: { chest: 2, waist: 0 } }));
    await logOutcome(db, entry(id, { happenedOn: '2026-03-08', ratings: { chest: 0 }, decision: 'returned' }));
    expect(await outcomeReportOf(db)).toMatchObject({ unseen: 1, regionsChecked: 2, regionsAgreed: 2, byVerdict: [{ kept: 0, returned: 1 }] });
  }));
});

describe('learning', () => {
  const worn = async (db: Db, title: string, ratings: object, more = {}) => {
    const id = await tee(db, title, IDEAL, more);
    await predict(db, id, 'M');
    await logOutcome(db, entry(id, { ratings }));
    return id;
  };
  const waist = async (db: Db) => (await openSuggestions(db)).filter((s) => s.field === 'waist');

  test('repeated feedback proposes a change, accepting makes a version, undo restores it', () => seeded(async (db) => {
    for (const t of ['One', 'Two', 'Three']) await worn(db, t, { waist: 1 });
    const [s] = await openSuggestions(db);
    expect(s).toMatchObject({ field: 'waist', before: { min: 44.5, max: 47 }, after: { min: 44, max: 46.5 } });
    const now = async () => (await currentSettings(db)).settings.bands.low!.waist;
    expect((await now()).min).toBe(44.5);
    await decideSuggestion(db, s!.id, 'accepted');
    expect(await now()).toEqual({ min: 44, max: 46.5 });
    await undoSettings(db);
    expect(await now()).toEqual({ min: 44.5, max: 47 });
  }));
  test('a dismissed suggestion does not come back', () => seeded(async (db) => {
    for (const t of ['One', 'Two', 'Three']) await logOutcome(db, entry(await tee(db, t), { ratings: { waist: 2 } }));
    await decideSuggestion(db, (await openSuggestions(db))[0]!.id, 'dismissed');
    expect(await openSuggestions(db)).toEqual([]);
  }));
  test('a kept tee worn again counts once', () => seeded(async (db) => {
    const g = await addToWardrobe(db, (await logOutcome(db, entry(await tee(db), { ratings: { waist: 1 } }))).id);
    for (const d of ['2026-03-02', '2026-03-03', '2026-03-04']) await logWear(db, g.id, { wornOn: d, ratings: { waist: 1 }, overall: 8, movement: '', rideUp: 0, notes: '' });
    expect(await openSuggestions(db)).toEqual([]);
  }));
  test('polos and unusual cuts teach the tee ranges nothing', () => seeded(async (db) => {
    for (const t of ['A', 'B', 'C']) await worn(db, t, { waist: 1 }, { category: 'polo' });
    for (const t of ['D', 'E', 'F']) await worn(db, t, { waist: 1 }, { cut: 'unusual' });
    expect(await waist(db)).toEqual([]);
  }));
  test('a later note about the collar does not erase what was said about the waist', () => seeded(async (db) => {
    const ids = [await worn(db, 'A', { waist: 1 }), await worn(db, 'B', { waist: 1 }), await worn(db, 'C', { waist: 1 })];
    expect(await waist(db)).toHaveLength(1);
    await logOutcome(db, entry(ids[0]!, { ratings: { collar: 0 }, happenedOn: '2026-04-01' }));
    expect(await waist(db)).toHaveLength(1);
  }));
  test('the same tees cannot push a range twice', () => seeded(async (db) => {
    for (const t of ['A', 'B', 'C']) await worn(db, t, { waist: 1 });
    const before = (await currentSettings(db)).settings.bands.low!.waist;
    await decideSuggestion(db, (await waist(db))[0]!.id, 'accepted');
    expect((await currentSettings(db)).settings.bands.low!.waist.max).toBeLessThan(before.max);
    expect(await waist(db)).toEqual([]);
  }));
});

test('with nothing to rank, your usual size is the one picked', () => {
  expect(startingSize(['S', 'M', 'L'], 'm')).toBe('M');
  expect(startingSize(['46', '48'], 'M')).toBe('46');
  expect(startingSize([], 'M')).toBeUndefined();
});
