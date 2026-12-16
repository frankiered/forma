/**
 * Gives the role `api_login`, which the API connects as, a new random password.
 *
 *   npx tsx scripts/set-database-login.mts <secrets file>
 *
 * The file is JSON outside the project, with `ref` and `dbPassword` from Supabase and `ca` with the path of its certificate.
 * The finished address is written back to it as `databaseUrl`. Nothing secret is printed.
 * Postgres receives only the scrambled form of the password, because statements such as this one end up in its logs.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { connection } from '../src/server/db/pool';

const path = process.argv[2];
if (!path) throw new Error('Name the secrets file.');
const secrets = JSON.parse(readFileSync(path, 'utf8')) as { ref: string; dbPassword: string; poolerHost: string; ca: string; databaseUrl?: string };
const ca = readFileSync(secrets.ca, 'utf8');

function scramble(password: string): string {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, 4096, 32, 'sha256');
  const key = (word: string) => createHmac('sha256', salted).update(word).digest();
  const stored = createHash('sha256').update(key('Client Key')).digest('base64');
  return `SCRAM-SHA-256$4096:${salt.toString('base64')}$${stored}:${key('Server Key').toString('base64')}`;
}

const password = randomBytes(32).toString('base64url');
const admin = new pg.Client(connection(`postgresql://postgres.${secrets.ref}:${encodeURIComponent(secrets.dbPassword)}@${secrets.poolerHost}:5432/postgres`, ca));
await admin.connect();
await admin.query(`alter role api_login with password '${scramble(password)}'`);
await admin.end();

const databaseUrl = `postgresql://api_login.${secrets.ref}:${password}@${secrets.poolerHost}:6543/postgres`;
writeFileSync(path, JSON.stringify({ ...secrets, databaseUrl }, null, 2));

const api = new pg.Client(connection(databaseUrl, ca));
await api.connect();
const { rows: [me] } = await api.query<{ who: string; tables: boolean }>("select session_user::text as who, has_schema_privilege('app', 'usage') as tables");
await api.end();
console.log(`Signed in through the pooler as ${me!.who}. By itself it ${me!.tables ? 'CAN' : 'cannot'} open the tables.`);
