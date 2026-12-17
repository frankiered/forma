/**
 * Reads real store pages through the deployed edge function, from job to result, without this computer contacting a store.
 *
 *   npx tsx scripts/check-live-retrieve.mts <secrets file> [store id ...] [--save <report.json>]        (needs Node 22 or newer)
 *
 * Without store ids it only checks that the function guards itself and reaches the queue. With them it reads, for each store,
 * the page of its last good check in evidence.json. It works for one invented account, which it removes at the end.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { withOwner, type Claims } from '../src/server/db/db';
import { openPool } from '../src/server/db/pool';

const args = process.argv.slice(2);
const at = args.indexOf('--save');
const report = at >= 0 ? args.splice(at, 2)[1] : undefined;
const [path, ...stores] = args;
if (!path) throw new Error('Name the secrets file.');
const s = JSON.parse(readFileSync(path, 'utf8')) as { url: string; ca: string; databaseUrl: string; retrieveSecret: string; keys: { anon: string; service_role: string } };
const call = (body: unknown, secret?: string) => fetch(`${s.url}/functions/v1/retrieve`, { method: 'POST', headers: { 'content-type': 'application/json', ...(secret === undefined ? {} : { 'x-forma-secret': secret }) }, body: JSON.stringify(body) });

console.log('without the secret:', (await call({ check: true })).status, ' with a wrong one:', (await call({ check: true }, 'x'.repeat(64))).status, ' with a signed-in key only:', (await fetch(`${s.url}/functions/v1/retrieve`, { method: 'POST', headers: { authorization: `Bearer ${s.keys.anon}` }, body: '{}' })).status);
const ready = await call({ check: true }, s.retrieveSecret);
console.log('with the secret:', ready.status, await ready.text());

if (stores.length) {
  const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(s.url, s.keys.service_role, quiet);
  const email = `forma-check-read-${randomUUID().slice(0, 8)}@example.com`;
  const made = await admin.auth.admin.createUser({ email, email_confirm: true });
  const id = made.data.user!.id;
  const database = openPool(s.databaseUrl, readFileSync(s.ca, 'utf8'));
  const results: Record<string, unknown>[] = [];
  try {
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    const { data } = await createClient(s.url, s.keys.anon, quiet).auth.verifyOtp({ email, token: link.data.properties?.email_otp ?? '', type: 'email' });
    const body = JSON.parse(Buffer.from(data.session!.access_token.split('.')[1]!, 'base64url').toString()) as { session_id: string; exp: number };
    const claims: Claims = { userId: id, sessionId: body.session_id, email, role: 'member', expiresAt: body.exp };
    for (const store of stores) {
      const file = `src/retailers/stores/${store}/evidence.json`;
      const good = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { checks: { ok: boolean; url: string; discovered?: unknown }[] }).checks.find((c) => c.ok && !c.discovered && new URL(c.url).pathname !== '/') : undefined;
      if (!good) { console.log(`${store}: no page to read`); continue; }
      const job = randomUUID();
      await withOwner(database, claims, (db) => db.query("insert into jobs (id, kind, url, store, payload) values ($1, 'import', $2, $3, $4)", [job, good.url, store, { fresh: true, light: false, sharedUrl: good.url }]));
      const started = Date.now();
      const answer = await call({ jobId: job }, s.retrieveSecret);
      type Row = { status: string; code: string; message: string; attempts: number; result: { product: { title: string; currency: string; composition: string; variants: { size: string; price: number | null; availability: string }[]; measurements: unknown[] } } | null };
      let row: Row | undefined;
      while (Date.now() - started < 100_000) {
        await new Promise((r) => setTimeout(r, 1500));
        [row] = await withOwner(database, claims, (db) => db.query<Row>('select status, code, message, attempts, result from jobs where id = $1', [job]));
        if (row && row.status !== 'running' && !(row.status === 'queued' && row.attempts === 0)) break;
      }
      const p = row?.result?.product;
      const line = { store, url: good.url, at: new Date().toISOString(), accepted: answer.status, status: row?.status, code: row?.code, seconds: Math.round((Date.now() - started) / 100) / 10, ...(p ? { title: p.title, currency: p.currency, composition: p.composition, sizes: new Set(p.variants.map((v) => v.size)).size, priced: p.variants.some((v) => v.price !== null), stock: p.variants.some((v) => v.availability !== 'unknown'), measurements: p.measurements.length } : { message: row?.message }) };
      results.push(line);
      console.log(JSON.stringify(line));
    }
  } finally {
    await admin.auth.admin.deleteUser(id);
    await database.close();
    // The newest answer of each store replaces its older one.
    const older = report && existsSync(report) ? (JSON.parse(readFileSync(report, 'utf8')) as { store: string }[]).filter((o) => !results.some((r) => r.store === o.store)) : [];
    if (report) writeFileSync(report, `${JSON.stringify([...older, ...results].sort((x, y) => String(x.store).localeCompare(String(y.store))), null, 1)}\n`);
  }
}
process.exit(0);
