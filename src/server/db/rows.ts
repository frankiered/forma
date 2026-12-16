import { Problem, gone } from '../services/problem';
import type { Db } from './db';

/** Names that are put into SQL come from this code only, and this keeps it that way. */
const name = (s: string): string => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`Not a name: ${s}`);
  return s;
};
const snake = (s: string): string => name(s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
/** label_size becomes labelSize. Only the column names change, never what is inside a JSON column. */
export const camel = <T>(row: object): T => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()), v])) as T;

/** Adds rows in the order given. Postgres itself turns the JSON into each column's type. */
export async function insert<T = Record<string, unknown>>(db: Db, table: string, rows: object[], ifPresent: 'fail' | 'skip' = 'fail'): Promise<T[]> {
  if (!rows.length) return [];
  const clean = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined).map(([k, v]) => [snake(k), v])));
  const columns = [...new Set(clean.flatMap(Object.keys))].join(', ');
  const added = await db.query(`insert into ${name(table)} (${columns}) select ${columns} from jsonb_populate_recordset(null::${name(table)}, $1::jsonb)${ifPresent === 'skip' ? ' on conflict do nothing' : ''} returning *`, [JSON.stringify(clean)]);
  return added.map((r) => camel<T>(r));
}

/** Changes the named columns of one record. False when it is not there. */
export async function change(db: Db, table: string, id: string, values: object): Promise<boolean> {
  const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined).map(([k, v]) => [snake(k), v]));
  const columns = Object.keys(clean).join(', ');
  const rows = columns
    ? await db.query(`update ${name(table)} set (${columns}) = (select ${columns} from jsonb_populate_record(null::${name(table)}, $2::jsonb)) where id = $1 returning 1 as ok`, [id, JSON.stringify(clean)])
    : await touch(db, table, id);
  return rows.length > 0;
}
/** For a record whose parts changed. Its version goes up, and other devices hear about it. */
export const touch = (db: Db, table: string, id: string) => db.query(`update ${name(table)} set id = id where id = $1 returning 1 as ok`, [id]);

export const remove = async (db: Db, table: string, id: string, what: string): Promise<void> => {
  if (!(await db.query(`delete from ${name(table)} where id = $1 returning 1 as ok`, [id])).length) throw gone(what);
};

export const stale = (current: unknown): Problem => new Problem('conflict', 'This was changed somewhere else first. Look at the newer version, then try again.', { current });
/** Takes hold of a record for a change made from `version`. A newer one is handed back in place of changing it. */
export async function hold(db: Db, table: string, id: string, version: number, what: string, current: () => Promise<unknown>): Promise<void> {
  const [row] = await db.query<{ version: number }>(`select version from ${name(table)} where id = $1 for update`, [id]);
  if (!row) throw gone(what);
  if (row.version !== version) throw stale(await current());
}
/** One writer at a time for this owner and this purpose, until the transaction ends. */
export const lock = (db: Db, purpose: string) => db.query("select pg_advisory_xact_lock(hashtextextended($1 || ':' || auth.uid(), 0))", [purpose]);
