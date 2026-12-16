import { PGlite, type Transaction } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { READERS, withOwner, type Claims, type Database, type Db } from '@/server/db/db';

const MIGRATIONS = path.resolve('supabase/migrations');
const read = (file: string) => readFileSync(file, 'utf8');

export interface Person { claims: Claims; run<T>(work: (db: Db) => Promise<T>): Promise<T> }
export interface TestDatabase extends Database {
  /** As the owner of the database, past every rule. For looking behind the scenes. */
  admin: Db;
  /** As a role, with the claims that Supabase's own services would set. */
  as<T>(role: 'anon' | 'authenticated' | 'service_role' | 'api_login', claims: object | null, work: (db: Db) => Promise<T>): Promise<T>;
  person(email?: string): Promise<Person>;
}

/** Runs the real migration files in memory. It uses a lot of memory, so each test file opens only one. */
export async function openTestDatabase(): Promise<TestDatabase> {
  const pg = new PGlite({ parsers: READERS });
  await pg.exec(read(path.join(__dirname, 'supabase.sql')));
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) await pg.exec(read(path.join(MIGRATIONS, file)));

  // Said once out loud, so that every later transaction has a user to go back to.
  await pg.exec('set session authorization postgres');

  const wrap = (on: PGlite | Transaction): Db => ({ query: async <T extends object>(text: string, params?: unknown[]) => (await on.query<T>(text, params)).rows });
  let open: Transaction | null = null;
  const transaction: Database['transaction'] = (work) => pg.transaction(async (tx) => {
    // The same role that the API connects as, so nothing works here that would fail in production.
    await tx.query('set local session authorization api_login');
    open = tx;
    try {
      return await work(wrap(tx));
    } finally {
      open = null;
    }
  });
  /** PGlite has one connection. Storage that is asked during a request is answered inside that request's transaction, as whoever asks. */
  async function inside<T>(tx: Transaction, role: string, claims: string, work: (db: Db) => Promise<T>): Promise<T> {
    const set = "select set_config('request.jwt.claims', $1, true), set_config('role', $2, true)";
    const before = (await tx.query<{ claims: string; role: string }>("select current_setting('request.jwt.claims', true) as claims, current_setting('role') as role")).rows[0]!;
    await tx.query('savepoint visitor');
    try {
      await tx.query(set, [claims, role]);
      const value = await work(wrap(tx));
      await tx.query(set, [before.claims, before.role]);
      await tx.query('release savepoint visitor');
      return value;
    } catch (error) {
      await tx.query('rollback to savepoint visitor');
      throw error;
    }
  }
  const database: Database = { transaction, close: () => pg.close() };
  const admin = wrap(pg);
  return {
    ...database, admin,
    as: (role, claims, work) => (open ? inside(open, role, claims ? JSON.stringify(claims) : '', work) : pg.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : '']);
      await tx.query(`set local role ${role}`);
      return work(wrap(tx));
    })),
    async person(email = `${randomUUID()}@example.test`) {
      const [user] = await admin.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [email]);
      const [session] = await admin.query<{ id: string }>('insert into auth.sessions (user_id) values ($1) returning id', [user!.id]);
      const claims: Claims = { userId: user!.id, sessionId: session!.id, email, role: 'owner', expiresAt: Math.floor(Date.now() / 1000) + 3600 };
      return { claims, run: (work) => withOwner(database, claims, work) };
    },
  };
}
