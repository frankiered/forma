/**
 * Starts the daily round the way Vercel's timer does, and waits until every list was read again.
 *
 *   npx tsx scripts/check-live-round.mts <secrets file> <app.env file> https://<site> [--old]
 *
 * `--old` first marks every list as two days old. Without it, lists that were read in the last 20 hours are left alone. This reads every store's
 * lists once, like the round does each morning, so there is no reason to run it often.
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { connection } from '../src/server/db/pool';

const [path, env, site, flag] = process.argv.slice(2);
const s = JSON.parse(readFileSync(path!, 'utf8')) as { ref: string; dbPassword: string; poolerHost: string; ca: string };
const secret = /^CRON_SECRET=["']?([^"'\r\n]+)/m.exec(readFileSync(env!, 'utf8'))?.[1];
if (!secret) throw new Error('The second file has no CRON_SECRET.');
const db = new pg.Client(connection(`postgresql://postgres.${s.ref}:${encodeURIComponent(s.dbPassword)}@${s.poolerHost}:5432/postgres`, readFileSync(s.ca, 'utf8')));
await db.connect();
if (flag === '--old') await db.query("update shops.lists set read_at = now() - interval '2 days', tried_at = now() - interval '2 days'");
const began = (await db.query<{ t: Date }>('select now() as t')).rows[0]!.t;
const wrong = await fetch(`${site}/api/cron/lists`, { headers: { authorization: 'Bearer wrong' } });
const r = await fetch(`${site}/api/cron/lists`, { headers: { authorization: `Bearer ${secret}` } });
console.log(`without the secret ${wrong.status}, with it ${r.status}`);
let before = -1;
// Each garment gets a minute, so two quiet minutes are the end.
for (let quiet = 0; quiet < 9;) {
  await new Promise((done) => setTimeout(done, 15_000));
  const { rows } = await db.query<{ n: number; garments: string }>("select count(*)::int as n, string_agg(distinct garment, ' ') as garments from shops.lists where tried_at >= $1", [began]);
  quiet = rows[0]!.n === before ? quiet + 1 : 0;
  if (!quiet) console.log(`${rows[0]!.n} lists, ${rows[0]!.garments ?? ''}`);
  before = rows[0]!.n;
}
const { rows } = await db.query<{ garment: string; lists: number; good: number; pieces: number; problems: string | null }>(
  `select garment, count(*)::int as lists, count(*) filter (where read_at >= $1)::int as good, sum(pieces)::int as pieces, string_agg(store || ': ' || case when message = '' then 'empty' else message end, '; ') filter (where read_at is null or read_at < $1) as problems
   from shops.lists where tried_at >= $1 group by garment order by garment`, [began]);
console.table(rows.map(({ problems: _, ...x }) => x));
for (const x of rows) if (x.problems) console.log(`${x.garment}: ${x.problems}`);
console.log((await db.query("select count(*)::int as pieces, count(distinct store)::int as stores, pg_size_pretty(pg_database_size(current_database())) as size from shops.pieces")).rows[0]);
console.log('not tried', (await db.query('select store, garment from shops.lists where tried_at < $1', [began])).rows.map((x) => `${x.store}/${x.garment}`).join(' ') || 'none');
await db.end();
