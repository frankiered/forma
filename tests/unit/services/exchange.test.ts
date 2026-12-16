import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import example from '../../../seed/example-seed.json';
import { attempt, type Db } from '@/server/db/db';
import { evaluateProduct } from '@/server/services/analysis';
import { listBodies } from '@/server/services/body';
import { exportFile, exportTables, importAny, type ExportFile, type Mode } from '@/server/services/exchange';
import { createGarment, getGarment, listGarments, logWear, removeGarment, updateGarment } from '@/server/services/garments';
import { listOutcomes, logOutcome } from '@/server/services/outcomes';
import { addPhoto, cleanPhoto } from '@/server/services/photos';
import { getPrediction, scoring } from '@/server/services/predictions';
import { getProduct, listProducts, saveImported } from '@/server/services/products';
import { listSaved, saveItem } from '@/server/services/saved';
import { importSeed } from '@/server/services/seed';
import { currentSettings, getPreferences, saveSettings, settingsHistory, updatePreferences } from '@/server/services/settings';
import { openTestDatabase, type Person, type TestDatabase } from './support/database';
import { frankieFitExport } from './support/frankiefit';
import { entry, memoryPhotos, page, tee } from './support/things';

let database: TestDatabase;
let picture: Uint8Array;
let me: Person;
let other: Person;
const photos = memoryPhotos();
const folder = (p: Person) => photos.folder(p.claims.userId);
beforeAll(async () => {
  database = await openTestDatabase();
  picture = await cleanPhoto(await sharp({ create: { width: 40, height: 30, channels: 3, background: '#336699' } }).jpeg().toBuffer());
}, 60_000);
afterAll(() => database.close());
beforeEach(async () => {
  [me, other] = [await database.person(), await database.person()];
  photos.files.clear();
});

/** A bit of everything, through the same functions that the app uses. */
const fill = (p: Person) => p.run(async (db) => {
  await importSeed(db, example);
  const typed = await tee(db, 'Typed');
  await saveImported(db, page(), { colour: 'Navy', size: 'M' });
  const saved = await saveItem(db, { productId: typed, size: 'M', colour: '', note: 'Nice' });
  await logOutcome(db, entry(typed, { ratings: { waist: 1 } }));
  const [g] = await listGarments(db);
  await logWear(db, g!.id, { wornOn: '2026-03-01', ratings: { chest: 0 }, overall: null, movement: '', rideUp: null, notes: 'Dinner' });
  await addPhoto(db, folder(p), g!.id, picture, 'Front');
  await updatePreferences(db, { version: (await getPreferences(db)).version, brands: ['Alder'] });
  return { typed, savedId: saved.id, garmentId: g!.id };
});
const write = async (p: Person, limit?: number): Promise<ExportFile> => JSON.parse(JSON.stringify(await exportFile(await p.run(exportTables), folder(p), limit)));
const restore = (p: Person, file: unknown, mode: Mode = 'merge') => p.run((db) => importAny(db, file, mode, folder(p)));
const total = (r: { counts: Record<string, { added: number }> }) => Object.values(r.counts).reduce((n, c) => n + c.added, 0);

describe('a Forma export', () => {
  test.each(['merge', 'replace'] as const)('restores every record into an empty account, photos included (%s)', async (mode) => {
    const { typed, garmentId } = await fill(me);
    const file = await write(me);
    expect(file.photos).toHaveLength(1);
    await restore(other, file, mode);
    const copy = await write(other);
    for (const name of Object.keys(file.tables)) expect(copy.tables[name], name).toEqual(file.tables[name]);
    expect(copy.photos).toEqual(file.photos);
    expect((await other.run((db) => getGarment(db, garmentId))).photos).toHaveLength(1);
    const scores = async (db: Db) => JSON.stringify(evaluateProduct(await getProduct(db, typed), await scoring(db)).ranking);
    expect(await other.run(scores)).toBe(await me.run(scores));
  });
  test('says nothing about the owner', async () => {
    await fill(me);
    const text = JSON.stringify(await write(me));
    for (const secret of [me.claims.userId, me.claims.email, 'owner_id', '"seq"']) expect(text).not.toContain(secret);
  });
  test('merging adds what is missing, keeps current edits, and can be repeated', async () => {
    await fill(me);
    const file = await write(me);
    const [a, b] = await me.run(async (db) => {
      const list = await listGarments(db);
      await updateGarment(db, list[0]!.id, { version: list[0]!.version, notes: 'Edited after export' });
      await removeGarment(db, list[1]!.id);
      await updatePreferences(db, { version: (await getPreferences(db)).version, usualSize: 'L' });
      return list;
    });
    const r = await restore(me, file);
    expect(r.counts.garments).toEqual({ found: 3, added: 1, skipped: 2 });
    await me.run(async (db) => {
      expect((await getGarment(db, a!.id)).notes).toBe('Edited after export');
      expect(Object.keys((await getGarment(db, b!.id)).measurements)).toEqual(Object.keys(b!.measurements));
      expect((await getPreferences(db)).usualSize).toBe('L');
    });
    expect(total(await restore(me, file))).toBe(0);
  });
  test('settings you changed here are kept when merging', async () => {
    await fill(me);
    const file = await write(me);
    await other.run(async (db) => saveSettings(db, { ...(await currentSettings(db)).settings, strongScore: 77 }, 'Mine'));
    await restore(other, file);
    expect((await other.run(currentSettings)).settings.strongScore).toBe(77);
    await restore(other, file, 'replace');
    expect((await other.run(currentSettings)).settings.strongScore).toBe(85);
  });
  test('replacing swaps in the whole file, and says which pictures nobody needs any more', async () => {
    await fill(me);
    const file = await write(me);
    await fill(other);
    const [old] = [...photos.files.keys()].filter((k) => k.startsWith(other.claims.userId));
    const r = await restore(other, file, 'replace');
    expect(r.unused.map((id) => `${other.claims.userId}/${id}.jpg`)).toEqual([old]);
    expect((await write(other)).tables).toEqual(file.tables);
  });
  test('replacing your own account does not lose a picture that the file had no room for', async () => {
    const { garmentId } = await fill(me);
    const file = await write(me, 0);
    expect(file).toMatchObject({ photos: [], photosLeftOut: 1 });
    expect((await restore(me, file, 'replace')).unused).toEqual([]);
    expect((await me.run((db) => getGarment(db, garmentId))).photos).toHaveLength(1);
  });
  test('a photo without its picture is reported, never shown broken', async () => {
    const { garmentId } = await fill(me);
    const r = await restore(other, await write(me, 0));
    expect(r.problems.join(' ')).toMatch(/1 photo is listed/);
    expect((await other.run((db) => getGarment(db, garmentId))).photos).toEqual([]);
  });
  test('the starting tees are not doubled, and their wear history finds them', async () => {
    await fill(me);
    await me.run((db) => createGarment(db, { name: 'Bought later', category: 'tshirt' }));
    const file = await write(me);
    await other.run((db) => importSeed(db, example));
    await restore(other, file);
    const [mine, theirs] = [await me.run(listGarments), await other.run(listGarments)];
    expect(theirs.map((g) => g.name).sort()).toEqual(mine.map((g) => g.name).sort());
    expect(await other.run(listBodies)).toHaveLength(1);
    expect(theirs.find((g) => g.name === mine[0]!.name)!.wears.map((w) => w.notes)).toEqual(['Dinner']);
  });
  test('a product you already have at that address takes the saved sizes that belong to it', async () => {
    const tables = await me.run(async (db) => {
      const id = await saveImported(db, page());
      await saveItem(db, { productId: id, size: 'M', colour: 'Navy', note: 'From the file' });
      return exportTables(db);
    });
    const here = await other.run((db) => saveImported(db, page()));
    await restore(other, await exportFile(tables, folder(me)));
    expect((await other.run(listSaved)).map((s) => [s.product.id, s.note])).toEqual([[here, 'From the file']]);
  });
  test('open screens hear about a restore once', async () => {
    await fill(me);
    const file = await write(me);
    await restore(other, file);
    const heard = await database.admin.query<{ payload: { table: string } }>('select payload from realtime.messages where topic = $1', [`owner:${other.claims.userId}`]);
    expect(heard.map((m) => m.payload.table)).toEqual(['*']);
  });
});

test('a trial run counts the same and changes nothing', async () => {
  await fill(me);
  const file = await write(me);
  photos.files.clear();
  const before = await write(other);
  let trial: unknown;
  await other.run((db) => attempt(db, async () => {
    trial = (await importAny(db, file, 'replace', folder(other), true)).counts;
    throw new Error('Undo');
  }));
  expect((await write(other)).tables).toEqual(before.tables);
  expect(photos.files.size).toBe(0);
  expect(trial).toEqual((await restore(other, file, 'replace')).counts);
});

describe('a damaged or hostile file changes nothing', () => {
  const broken: [string, (f: ExportFile) => void, RegExp][] = [
    ['a length below zero', (f) => { f.tables.garment_measurements![0]!.cm = -4; }, /cannot be right/],
    ['a date that does not exist', (f) => { f.tables.wears![0]!.worn_on = '2026-02-31'; }, /cannot be right/],
    ['another owner', (f) => { f.tables.garments![0]!.owner_id = '00000000-0000-4000-8000-000000000001'; }, /unknown column: owner_id/],
    ['a script as a link', (f) => { f.tables.products![0]!.canonical_url = 'javascript:alert(1)'; }, /not a web address/],
    ['an unknown table', (f) => { f.tables['garments; drop table garments'] = []; }, /unknown part/],
    ['a column that is SQL', (f) => { f.tables.garments![0]!['name) select 1; --'] = 'x'; }, /unknown column/],
    ['settings out of range', (f) => { (f.tables.settings_versions![0]!.settings as Record<string, unknown>).strongScore = 900; }, /settings is not valid/],
    ['a picture that is not one', (f) => { f.photos[0]!.base64 = Buffer.from('<html></html>').toString('base64'); }, /JPEG, PNG or WebP/],
    ['a path as a picture', (f) => { f.photos[0]!.id = '../../evil'; }, /export file/],
  ];
  test.each(broken)('%s', async (_, spoil, message) => {
    await fill(me);
    const file = await write(me);
    spoil(file);
    for (const mode of ['merge', 'replace'] as const) await expect(restore(other, file, mode), mode).rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(message) });
    expect(Object.values((await write(other)).tables).flat()).toEqual([]);
  });
  test('something else entirely', async () => {
    for (const raw of [{ hello: 1 }, null, 'text', []]) await expect(restore(me, raw)).rejects.toThrow(/export/i);
  });
});

describe('a FrankieFit export', () => {
  test('brings over everything, as it was', async () => {
    const r = await restore(me, frankieFitExport(picture));
    expect(r.problems).toEqual([expect.stringMatching(/1 saved comparison was left out/)]);
    expect(r.counts).toMatchObject({ garments: { found: 2, added: 2 }, wears: { added: 1 }, washes: { added: 1 }, photos: { added: 1 }, products: { added: 1 }, saved_items: { added: 1 }, outcomes: { added: 1 }, settings_versions: { added: 2 } });
    await me.run(async (db) => {
      const [alpha, later] = await listGarments(db);
      expect(alpha).toMatchObject({ name: 'Alpha Cotton Tee', isReference: true, isSeed: true, notes: 'Edited in the old app', feedback: { waist: 2 }, createdAt: '2026-02-01T10:00:00.000Z', wears: [{ wornOn: '2026-02-03', notes: 'Dinner' }], photos: [{ caption: 'Front' }] });
      expect(later).toMatchObject({ isReference: false, washes: [{ method: 'Cold' }] });
      const [p] = await listProducts(db);
      expect(p).toMatchObject({ title: 'Page tee', edited: ['stretch'], importNotes: { notes: ['One table could not be read.'], rejected: [] }, notes: 'Wait for a sale', measurements: [{ cm: 51, chosen: true }], evidence: [{ origin: 'import' }] });
      const [o] = await listOutcomes(db);
      expect(o).toMatchObject({ garmentId: later!.id, colour: 'White', predictedFirst: true, ratings: { waist: 1 } });
      expect((await getPrediction(db, o!.predictionId))!).toMatchObject({ engineVersion: '0.9.0', result: { score: 91 } });
      expect(await listSaved(db)).toMatchObject([{ note: 'For spring', verdict: 'strong' }]);
      expect((await settingsHistory(db)).map((v) => [v.number, v.parent, v.settings.strongScore])).toEqual([[2, 1, 88], [1, null, 85]]);
      expect(await getPreferences(db)).toMatchObject({ unit: 'in', priceCap: 80, hem: 'curved' });
    });
    expect(photos.files.size).toBe(1);
  });
  test('can be repeated, also after the starting tees were loaded here', async () => {
    await me.run((db) => importSeed(db, example));
    await restore(me, frankieFitExport(picture));
    const names = async () => (await me.run(listGarments)).map((g) => g.name).sort();
    expect(await names()).toEqual(['Alpha Cotton Tee', 'Beta Stretch Tee', 'Bought later', 'Gamma Curved Tee']);
    expect(total(await restore(me, frankieFitExport(picture)))).toBe(0);
    expect(await names()).toHaveLength(4);
  });
  test('with damaged text inside changes nothing', async () => {
    const file = frankieFitExport(picture);
    file.tables.garments[0]!.feedback = '{"waist":';
    await expect(restore(me, file)).rejects.toThrow(/garments.feedback is damaged/);
    file.tables.garments[0]!.feedback = '{}';
    file.tables.photos[0]!.file_name = '../../evil.jpg';
    await expect(restore(me, file)).rejects.toThrow(/photo name/);
    expect(await me.run(listGarments)).toEqual([]);
  });
});
