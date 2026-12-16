import { signedOut } from '../services/problem';

/** One open transaction. Moments arrive as ISO strings, plain dates as yyyy-mm-dd, and whole numbers as numbers. */
export interface Db { query<T extends object = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> }
export interface Database { transaction<T>(work: (db: Db) => Promise<T>): Promise<T>; close(): Promise<void> }

/** Who is asking, read from a token that has been checked. */
export interface Claims { userId: string; sessionId: string; email: string; role: 'owner' | 'member'; expiresAt: number }

/**
 * Runs work as one person, in one transaction. The database itself then refuses every row that is not theirs.
 * All settings are local to the transaction, so nothing is left behind on a pooled connection.
 */
export function withOwner<T>(database: Database, claims: Claims, work: (db: Db) => Promise<T>): Promise<T> {
  return database.transaction(async (db) => {
    const jwt = JSON.stringify({ sub: claims.userId, session_id: claims.sessionId, role: 'authenticated', aud: 'authenticated' });
    await db.query("select set_config('request.jwt.claims', $1, true), set_config('search_path', 'app', true), set_config('timezone', 'UTC', true), set_config('role', 'authenticated', true)", [jwt]);
    const [session] = await db.query<{ live: boolean }>('select session_live() as live');
    if (!session?.live) throw signedOut();
    return work(db);
  });
}

/** Counts a sign-in attempt. Answers the seconds to wait, or 0. This is all the API's own role can do by itself. */
export const countAttempt = (database: Database, bucket: string, limit: number, seconds: number): Promise<number> =>
  database.transaction(async (db) => (await db.query<{ wait: number }>('select guard.count_attempt($1, $2, $3) as wait', [bucket, limit, seconds]))[0]!.wait);

/** Runs work that may fail without losing the rest of the transaction. */
export async function attempt<T>(db: Db, work: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  await db.query('savepoint attempt');
  try {
    const value = await work();
    await db.query('release savepoint attempt');
    return { ok: true, value };
  } catch (error) {
    await db.query('rollback to savepoint attempt');
    // Going back keeps the savepoint. Left there, it would catch the rollback of an attempt around this one.
    await db.query('release savepoint attempt');
    return { ok: false, error };
  }
}

/** Runs work, keeps what it answers, and undoes everything it changed. */
export async function trial<T>(db: Db, work: () => Promise<T>): Promise<T> {
  let value: T | undefined;
  const undo = new Error('undo');
  const done = await attempt(db, async () => {
    value = await work();
    throw undo;
  });
  if (!done.ok && done.error !== undo) throw done.error;
  return value as T;
}

const moment = (text: string): string => new Date(text.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString();
/** How each driver should read the types that it would otherwise turn into something local or inexact. */
export const READERS: Record<number, (text: string) => unknown> = { 20: Number, 1082: (text) => text, 1114: (text) => moment(`${text}+00`), 1184: moment };
