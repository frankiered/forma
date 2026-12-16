import { z } from 'zod';
import { bodyDataSchema, explain, preferencesSchema, ratingsSchema, settingsSchema } from '@/domain/schemas';
import type { Db } from '../db/db';
import { lock } from '../db/rows';
import { fromFrankieFit } from './frankiefit';
import { cleanPhoto, type PhotoFolder } from './photos';
import { Problem } from './problem';
import { importSeed } from './seed';

/**
 * Parents first. `owned` rows belong to a parent and are only merged together with it.
 * Jobs, replies and deletions are the server's own notes, so they are not part of the file.
 */
const TABLES: { name: string; key?: string; parent?: readonly [string, string]; owned?: boolean }[] = [
  { name: 'preferences', key: 'owner_id' }, { name: 'settings_versions', key: 'number' }, { name: 'suggestion_decisions', key: 'suggestion_id' }, { name: 'seed_items', key: 'seed_key' }, { name: 'body_snapshots' },
  { name: 'garments' }, { name: 'garment_measurements', key: 'garment_id || field', parent: ['garments', 'garment_id'], owned: true },
  { name: 'wears', parent: ['garments', 'garment_id'] }, { name: 'washes', parent: ['garments', 'garment_id'] }, { name: 'photos', parent: ['garments', 'garment_id'] },
  { name: 'products' }, { name: 'product_evidence', parent: ['products', 'product_id'], owned: true }, { name: 'product_variants', parent: ['products', 'product_id'], owned: true },
  { name: 'product_measurements', parent: ['products', 'product_id'], owned: true }, { name: 'product_body_ranges', parent: ['products', 'product_id'], owned: true },
  { name: 'predictions' }, { name: 'saved_items', parent: ['products', 'product_id'] }, { name: 'outcomes', parent: ['predictions', 'prediction_id'] },
  { name: 'searches' }, { name: 'ai_handoffs' },
];
export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
export interface ExportFile { format: 'forma-export'; version: 1; exportedAt: string; tables: Tables; photos: { id: string; base64: string }[]; photosLeftOut: number }

// Export ------------------------------------------------------------------------------
export async function exportTables(db: Db): Promise<Tables> {
  const out: Tables = {};
  for (const { name } of TABLES) out[name] = (await db.query<{ row: Row }>(`select to_jsonb(t) - 'owner_id' - 'seq' as row from ${name} t order by seq`)).map((r) => r.row);
  return out;
}
/** Photos that no longer fit are counted, never dropped in silence. The host does not take a file over 4.5 MB back in one piece. */
export async function exportFile(tables: Tables, folder: PhotoFolder, limit = 4_000_000): Promise<ExportFile> {
  let room = limit - JSON.stringify(tables).length;
  const photos: ExportFile['photos'] = [];
  for (const { id, bytes } of (tables.photos ?? []) as { id: string; bytes: number }[]) {
    if (bytes * 1.4 > room) continue;
    const file = await folder.read(id);
    if (!file) continue;
    const base64 = Buffer.from(file).toString('base64');
    room -= base64.length + 70;
    photos.push({ id, base64 });
  }
  return { format: 'forma-export', version: 1, exportedAt: new Date().toISOString(), tables, photos, photosLeftOut: (tables.photos ?? []).length - photos.length };
}

// Checking ----------------------------------------------------------------------------
const fileSchema = z.object({
  format: z.literal('forma-export'), version: z.literal(1), exportedAt: z.string(), tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown())).max(200_000)),
  photos: z.array(z.object({ id: z.uuid(), base64: z.base64() })).max(5000).default([]), photosLeftOut: z.number().int().nonnegative().default(0),
});
const loose = z.object({}).loose();
const webUrl = z.url({ protocol: /^https?$/ });
const words = z.array(z.string());
/** Columns that hold more than one thing, checked against the same schemas the app writes with. */
const JSON_COLUMNS: Record<string, Record<string, z.ZodType>> = {
  body_snapshots: { data: bodyDataSchema }, garments: { feedback: ratingsSchema }, wears: { ratings: ratingsSchema }, outcomes: { ratings: ratingsSchema },
  settings_versions: { settings: settingsSchema }, preferences: { data: preferencesSchema }, suggestion_decisions: { suggestion: loose },
  products: {
    edited: words, images: z.array(webUrl), chosen: z.object({ colour: z.string(), size: z.string() }).nullable(),
    import_notes: z.object({ notes: words.optional(), rejected: z.array(z.object({ what: z.string(), why: z.string() })).optional() }),
  },
  predictions: {
    input: z.object({ garment: z.object({ measurements: loose, conflicts: words, stretch: z.string() }).loose(), context: loose }),
    result: z.object({ verdict: z.enum(['strong', 'try_first', 'skip', 'insufficient']), scenarios: z.array(z.unknown()), verdictReasons: words, summary: z.string(), compromise: z.string() }).loose(),
  },
  searches: { query: z.object({ category: z.string(), brands: words, stores: words }).loose(), filters: loose, live: z.object({ hits: z.array(loose), unverified: z.array(loose), messages: words }).nullable() },
  ai_handoffs: { products: z.array(loose), left_out: words },
};
const damaged = (text: string): Problem => new Problem('invalid', text);

function checkRow(table: string, row: Row, columns: Set<string>): void {
  for (const [key, value] of Object.entries(row)) {
    if (!columns.has(key)) throw damaged(`${table} has an unknown column: ${key}.`);
    // These become links on a screen.
    if (key.endsWith('url') && value && !webUrl.safeParse(value).success) throw damaged(`${table}.${key} is not a web address.`);
  }
  for (const [column, schema] of Object.entries(JSON_COLUMNS[table] ?? {})) {
    if (!(column in row)) continue;
    const result = schema.safeParse(row[column]);
    if (!result.success) throw damaged(`${table}.${column} is not valid. ${explain(result.error)}`);
  }
}

// Import ------------------------------------------------------------------------------
export type Mode = 'merge' | 'replace';
export interface ImportCounts { found: number; added: number; skipped: number }
export interface ImportReport {
  format: string; counts: Record<string, ImportCounts>; problems: string[];
  /** Pictures that nothing points at any more. They are removed once the change is final. */
  unused: string[];
}

/** Reads any of the three files this app knows. A problem anywhere changes nothing, because the whole transaction is undone. */
export async function importAny(db: Db, raw: unknown, mode: Mode, folder: PhotoFolder, dryRun = false): Promise<ImportReport> {
  const format = (raw as { format?: unknown } | null)?.format;
  await lock(db, 'restore');
  await db.query("select set_config('app.quiet', 'on', true)");
  let report: ImportReport;
  try {
    if (format === 'frankiefit-seed') {
      const { added, skipped } = await importSeed(db, raw);
      report = { format, counts: { seed_items: { found: added + skipped, added, skipped } }, problems: [], unused: [] };
    } else if (format === 'frankiefit-export') {
      const { file, problems } = fromFrankieFit(raw);
      const done = await importFile(db, file, mode, folder, dryRun);
      report = { ...done, format, problems: [...problems, ...done.problems] };
    } else report = { ...(await importFile(db, raw, mode, folder, dryRun)), format: 'forma-export' };
  } catch (error) {
    // A value that the database refuses, such as a length below zero or a date that does not exist.
    const { code, message } = error as { code?: string; message?: string };
    if (/^2[23]/.test(code ?? '')) throw damaged(`This file holds something that cannot be right: ${message}.`);
    throw error;
  }
  await db.query('insert into import_audits (format, mode, counts, problems) values ($1, $2, $3::jsonb, $4::jsonb)', [report.format, mode, JSON.stringify(report.counts), JSON.stringify(report.problems)]);
  await db.query("select set_config('app.quiet', '', true), announce_all()");
  return report;
}

const idsOf = async (db: Db, table: string): Promise<Set<unknown>> => new Set((await db.query<{ id: string }>(`select id from ${table}`)).map((r) => r.id));

/** The same thing may have another id here: a starting tee is known by its seed key, and a product by its address. */
async function matches(db: Db, tables: Tables): Promise<Map<unknown, string>> {
  const out = new Map<unknown, string>();
  const note = (theirs: unknown, mine: string | undefined) => void (mine && mine !== theirs && out.set(theirs, mine));
  const seeds = new Map((await db.query<{ seed_key: string; entity_id: string }>("select seed_key, entity_id from seed_items where kind in ('body', 'garment')")).map((r) => [r.seed_key, r.entity_id]));
  for (const s of tables.seed_items ?? []) note(s.entity_id, seeds.get(String(s.seed_key)));
  const addresses = new Map((await db.query<{ id: string; url: string }>('select id, canonical_url as url from products where canonical_url is not null')).map((r) => [r.url, r.id]));
  for (const p of tables.products ?? []) note(p.id, addresses.get(String(p.canonical_url)));
  return out;
}

/**
 * `merge` adds what is missing and leaves everything you have now alone, settings included.
 * `replace` swaps in the whole file.
 */
async function importFile(db: Db, raw: unknown, mode: Mode, folder: PhotoFolder, dryRun: boolean): Promise<Omit<ImportReport, 'format'>> {
  const parsed = fileSchema.safeParse(raw);
  if (!parsed.success) throw damaged(`This is not a Forma or FrankieFit export file. ${explain(parsed.error)}`);
  const { tables, photosLeftOut } = parsed.data;
  const unknown = Object.keys(tables).find((name) => !TABLES.some((t) => t.name === name));
  if (unknown) throw damaged(`This file has an unknown part: ${unknown}.`);
  if (mode === 'replace' && !tables.settings_versions?.length) throw damaged('This export file has no settings, so it cannot replace everything.');

  const pictures = new Map(parsed.data.photos.map((p) => [p.id, p.base64]));
  const picturesHere = await idsOf(db, 'photos');
  if (mode === 'replace') for (const { name } of [...TABLES].reverse()) await db.query(`delete from ${name}`);
  // While nothing was ever decided here, the settings in the file come along.
  const fresh = (await db.query('select 1 from settings_versions where number > 1 limit 1')).length === 0;
  if (fresh && tables.settings_versions?.length) await db.query('delete from settings_versions');
  const here = await matches(db, tables);

  const added: Record<string, Set<unknown>> = {};
  const counts: Record<string, ImportCounts> = {};
  let lost = 0;
  for (const { name, key = 'id', parent, owned } of TABLES) {
    const found = tables[name] ?? [];
    const columns = new Set((await db.query<{ c: string }>("select column_name as c from information_schema.columns where table_schema = 'app' and table_name = $1 and column_name not in ('owner_id', 'seq')", [name])).map((r) => r.c));
    for (const row of found) checkRow(name, row, columns);
    const parents = parent && (owned ? added[parent[0]]! : await idsOf(db, parent[0]));
    const garments = name === 'outcomes' ? await idsOf(db, 'garments') : null;
    const rows: Row[] = [];
    for (const original of found) {
      if ((name === 'settings_versions' && !fresh) || here.has(original.id)) continue;
      const row: Row = { ...original };
      for (const column of ['garment_id', 'product_id']) if (column in row) row[column] = here.get(row[column]) ?? row[column];
      if (garments && !garments.has(row.garment_id)) row.garment_id = null;
      if (parent && !parents!.has(row[parent[1]])) continue;
      if (name === 'photos') {
        const base64 = pictures.get(String(row.id));
        if (!base64 && !picturesHere.has(row.id)) {
          lost++;
          continue;
        }
        if (base64 && !picturesHere.has(row.id)) {
          const jpeg = await cleanPhoto(Buffer.from(base64, 'base64'));
          if (!dryRun) await folder.put(String(row.id), jpeg);
          row.bytes = jpeg.byteLength;
        }
      }
      rows.push(row);
    }
    added[name] = await add(db, name, key, rows);
    if (found.length) counts[name] = { found: found.length, added: added[name].size, skipped: found.length - added[name].size };
  }
  const problems: string[] = [];
  if (lost) problems.push(`${lost} ${lost === 1 ? 'photo is' : 'photos are'} listed, but the picture itself is not in this file.`);
  if (photosLeftOut > lost) problems.push(`${photosLeftOut} photos did not fit when this file was made.`);
  const still = await idsOf(db, 'photos');
  return { counts, problems, unused: [...picturesHere].filter((id) => !still.has(id)).map(String) };
}

/** Adds rows that are not here yet, in the order of the file. Restoring a record on purpose undoes its deletion. */
async function add(db: Db, table: string, key: string, rows: Row[]): Promise<Set<unknown>> {
  if (!rows.length) return new Set();
  const json = JSON.stringify(rows);
  const columns = [...new Set(rows.flatMap(Object.keys))].join(', ');
  if (key === 'id') await db.query("delete from deletions where table_name = $1 and record_id in (select (x ->> 'id')::uuid from jsonb_array_elements($2::jsonb) x)", [table, json]);
  return new Set((await db.query<{ key: unknown }>(`insert into ${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::${table}, $1::jsonb) on conflict do nothing returning ${key} as key`, [json])).map((r) => r.key));
}
