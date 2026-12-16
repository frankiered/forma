import { createHash } from 'node:crypto';
import { z } from 'zod';
import { explain } from '@/domain/schemas';
import type { ExportFile, Row, Tables } from './exchange';
import { Problem } from './problem';

const photoName = /^[\w-]+\.(jpg|png|webp)$/;
const schema = z.object({
  format: z.literal('frankiefit-export'), version: z.literal(1), exportedAt: z.string(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))).max(200_000)),
  photos: z.array(z.object({ file: z.string().regex(photoName), base64: z.base64() })).max(5000), photosLeftOut: z.number().int().nonnegative().default(0),
});
const RENAMED: Record<string, string> = { shortlist: 'saved_items', wear_logs: 'wears', wash_logs: 'washes' };
const KNOWN = [
  'seed_items', 'body_snapshots', 'garments', 'garment_measurements', 'wear_logs', 'wash_logs', 'photos', 'products', 'product_evidence', 'product_variants', 'product_measurements', 'product_body_ranges',
  'predictions', 'shortlist', 'outcomes', 'settings_versions', 'suggestion_decisions',
];
/** SQLite kept these as text. */
const JSON_TEXT = ['data', 'feedback', 'ratings', 'settings', 'edited', 'import_notes', 'input', 'result', 'suggestion'];
const TRUTH = ['is_reference', 'is_seed', 'chosen', 'predicted_first'];
const IDS = ['id', 'garment_id', 'product_id', 'prediction_id', 'source_outcome_id'];

/** The same text always gives the same id, so a file can be restored twice without adding anything twice. */
export function stableId(text: string): string {
  if (z.uuid().safeParse(text).success) return text.toLowerCase();
  const h = createHash('sha256').update(text).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Rewrites an export of the first version into the shape that Forma restores. Facts are carried over, never worked out again. */
export function fromFrankieFit(raw: unknown): { file: ExportFile; problems: string[] } {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new Problem('invalid', `This is not a FrankieFit export file. ${explain(parsed.error)}`);
  const { tables: old, photos, photosLeftOut, exportedAt } = parsed.data;
  const unknown = Object.keys(old).find((t) => !KNOWN.includes(t) && t !== 'meta' && t !== 'comparisons');
  if (unknown) throw new Problem('invalid', `This file has an unknown part: ${unknown}.`);

  const tables: Tables = {};
  for (const name of KNOWN) tables[RENAMED[name] ?? name] = (old[name] ?? []).map((row) => convert(name, row));
  const preferences = (old.meta ?? []).find((m) => m.key === 'preferences');
  tables.preferences = preferences ? [{ data: read('meta', 'value', preferences.value) }] : [];

  const names = new Map((old.photos ?? []).map((p) => [String(p.file_name), stableId(String(p.id))]));
  if ([...names.keys()].some((name) => !photoName.test(name))) throw new Problem('invalid', 'A photo name in this file is not allowed.');
  const comparisons = old.comparisons?.length ?? 0;
  return {
    file: { format: 'forma-export', version: 1, exportedAt, tables, photos: photos.flatMap((p) => (names.has(p.file) ? [{ id: names.get(p.file)!, base64: p.base64 }] : [])), photosLeftOut },
    problems: comparisons ? [`${comparisons} saved ${comparisons === 1 ? 'comparison was' : 'comparisons were'} left out. Forma compares any two products without saving them first.`] : [],
  };
}

function read(table: string, column: string, value: unknown): unknown {
  try {
    return JSON.parse(String(value));
  } catch {
    throw new Problem('invalid', `${table}.${column} is damaged.`);
  }
}

function convert(table: string, old: Row): Row {
  const row: Row = {};
  for (const [key, value] of Object.entries(old)) {
    if (JSON_TEXT.includes(key)) row[key] = read(table, key, value);
    else if (TRUTH.includes(key)) row[key] = value === 1;
    // A seed item points at a garment, a body, or a settings number. Only the first two are ids.
    else if (IDS.includes(key) || (key === 'entity_id' && old.kind !== 'settings')) row[key] = value === null ? null : stableId(String(value));
    else row[key] = value;
  }
  const rename = (from: string, to: string, value = row[from]) => {
    delete row[from];
    row[to] = value;
  };
  if (table === 'settings_versions') rename('version', 'number');
  if (table === 'seed_items') rename('imported_at', 'created_at');
  if (table === 'suggestion_decisions') {
    rename('decided_at', 'created_at');
    // Not a record id: it spells out the field and the range.
    rename('id', 'suggestion_id', old.id);
  }
  if (table === 'garment_measurements') row.created_at = row.updated_at;
  if (table === 'product_evidence') row.origin = 'import';
  if (table === 'products' && Array.isArray(row.import_notes)) row.import_notes = { notes: row.import_notes, rejected: [] };
  if (table === 'photos') {
    delete row.file_name;
    delete row.mime;
  }
  // Every row says when it last changed, so one that never changed says when it was made.
  if ('created_at' in row && !('updated_at' in row)) row.updated_at = row.created_at;
  return row;
}
