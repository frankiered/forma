import { createHash } from 'node:crypto';
import { countAttempt, type Database } from '../db/db';
import { Problem } from '../services/problem';

/** The caller's network address, as the host writes it. It is only ever stored as a hash. */
export const networkOf = (request: Request): string => request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

/** Counted in the database, because every copy of the server has a memory of its own. */
export async function limit(database: Database, kind: string, who: string, most: number, seconds: number): Promise<void> {
  const wait = await countAttempt(database, createHash('sha256').update(`${kind}:${who}`).digest('hex'), most, seconds);
  if (wait) throw new Problem('rate_limited', `Too many tries. Wait ${wait < 90 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`}, then try again.`, { retryAfter: wait });
}
