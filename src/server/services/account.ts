import type { z } from 'zod';
import type { me } from '@/contract/v1';
import { withOwner, type Claims, type Database, type Db } from '../db/db';
import { isEmpty } from './seed';

type Me = z.output<typeof me>;
export const meOf = async (db: Db, { userId, email, role }: Claims): Promise<Me> => ({ id: userId, email, role, empty: await isEmpty(db) });
export const whoIs = (database: Database, claims: Claims): Promise<Me> => withOwner(database, claims, (db) => meOf(db, claims));

/** Every row of this person, the note about what was deleted last. */
export async function removeRows(db: Db): Promise<void> {
  await db.query("select set_config('app.quiet', 'on', true)");
  const tables = await db.query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE' order by table_name = 'deletions', table_name");
  for (const { name } of tables) await db.query(`delete from ${name}`);
}
