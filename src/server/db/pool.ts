import pg from 'pg';
import { READERS, type Database, type Db } from './db';

/** True for this computer only. `localhost.evil.example` is not. An address that cannot be read counts as remote. */
export function isLocal(url: string): boolean {
  try {
    return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Encrypted and checked, or not at all. The driver lets words in the address overrule its options, so those are taken out. */
export function connection(url: string, ca?: string): { connectionString: string; ssl: false | { ca: string; rejectUnauthorized: true } } {
  const address = new URL(url);
  for (const key of [...address.searchParams.keys()]) if (/ssl|compat/i.test(key)) address.searchParams.delete(key);
  if (isLocal(url)) return { connectionString: address.href, ssl: false };
  if (!ca?.trim()) throw new Error('DATABASE_CA is missing. Without it the identity of the database cannot be checked, so no connection is made.');
  return { connectionString: address.href, ssl: { ca, rejectUnauthorized: true } };
}

/**
 * Postgres through the transaction pooler. Statements carry no names, because the next one may run on another connection.
 * The pool is small on purpose: every running copy of the server has its own.
 */
export function openPool(url: string, ca?: string): Database {
  const pool = new pg.Pool({
    ...connection(url, ca), max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000,
    types: { getTypeParser: ((id: number, format?: 'text' | 'binary') => READERS[id] ?? pg.types.getTypeParser(id, format as 'text')) as typeof pg.types.getTypeParser },
  });
  // A connection that breaks while idle is replaced by the pool. Without a listener it would end the process.
  pool.on('error', () => undefined);
  return {
    async transaction<T>(work: (db: Db) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query('begin');
        const value = await work({ query: async <R extends object>(text: string, params?: unknown[]) => (await client.query(text, params)).rows as R[] });
        await client.query('commit');
        return value;
      } catch (error) {
        await client.query('rollback').catch((e: Error) => { broken = e; });
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}
