/**
 * Proves on the real Supabase project that two people cannot reach each other's data.
 *
 *   npx tsx scripts/check-live-isolation.mts <secrets file>        (needs Node 22 or newer, for its WebSocket)
 *
 * It makes two invented accounts, tries every way in, removes both, and checks that nothing is left.
 * example.com addresses receive no mail. No real person's data is read or written.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { withOwner, type Claims } from '../src/server/db/db';
import { connection, openPool } from '../src/server/db/pool';

const path = process.argv[2];
if (!path) throw new Error('Name the secrets file.');
const s = JSON.parse(readFileSync(path, 'utf8')) as { ref: string; url: string; dbPassword: string; poolerHost: string; ca: string; databaseUrl: string; keys: { anon: string; service_role: string } };
const ca = readFileSync(s.ca, 'utf8');

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok || detail === '' ? '' : `  (${JSON.stringify(detail)})`}`);
};
const refused = async (work: () => Promise<unknown>): Promise<boolean> => work().then(() => false, () => true);

const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(s.url, s.keys.service_role, quiet);
const owner = new pg.Client(connection(`postgresql://postgres.${s.ref}:${encodeURIComponent(s.dbPassword)}@${s.poolerHost}:5432/postgres`, ca));
const database = openPool(s.databaseUrl, ca);

interface Person { id: string; token: string; client: SupabaseClient; claims: Claims }
const made: string[] = [];
async function person(name: string): Promise<Person> {
  const email = `forma-check-${name}-${randomUUID().slice(0, 8)}@example.com`;
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (!created.data.user) throw new Error(`No account was made: ${created.error?.message}`);
  made.push(created.data.user.id);
  // The code is taken from the admin API, so no mail is sent.
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const client = createClient(s.url, s.keys.anon, quiet);
  const { data, error } = await client.auth.verifyOtp({ email, token: link.data.properties?.email_otp ?? '', type: 'email' });
  if (!data.session) throw new Error(`Signing in failed: ${error?.message}`);
  const body = JSON.parse(Buffer.from(data.session.access_token.split('.')[1]!, 'base64url').toString()) as { session_id: string; exp: number };
  return { id: created.data.user.id, token: data.session.access_token, client, claims: { userId: created.data.user.id, sessionId: body.session_id, email, role: 'member', expiresAt: body.exp } };
}
const rpc = async (token: string, name: string, body: object) => (await fetch(`${s.url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: s.keys.anon, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;

try {
  await owner.connect();
  const { rows: tables } = await owner.query<{ name: string; forced: boolean; policies: number }>(`
    select c.relname as name, c.relrowsecurity and c.relforcerowsecurity as forced, (select count(*)::int from pg_policies p where p.schemaname = 'app' and p.tablename = c.relname) as policies
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind = 'r' order by 1`);
  check(`access rules are forced on all ${tables.length} tables`, tables.length > 20 && tables.every((t) => t.forced && t.policies === 1), tables.filter((t) => !t.forced || t.policies !== 1));

  const closed = await createClient(s.url, s.keys.anon, quiet).auth.signInWithOtp({ email: `nobody-${randomUUID()}@example.com` });
  check('a stranger cannot sign up', !!closed.error);

  const [a, b] = [await person('a'), await person('b')];
  const garment = randomUUID();
  const product = randomUUID();

  await withOwner(database, a.claims, async (db) => {
    await db.query("insert into garments (id, name, category, notes) values ($1, 'Invented tee', 'tshirt', 'only A may read this')", [garment]);
    await db.query("insert into garment_measurements (garment_id, field, cm, original_value, original_unit, method, landmark, reliability) values ($1, 'chest', 50, 50, 'cm', 'flat_rested', 'same', 'owner_measured')", [garment]);
    await db.query("insert into products (id, title, canonical_url) values ($1, 'Invented product', 'https://shop.example/p/1')", [product]);
    await db.query("insert into body_snapshots (label, data) values ('Invented', '{}')");
    await db.query("insert into searches (id, text, query) values ($1, 'invented search', '{}')", [randomUUID()]);
    await db.query("insert into preferences (data) values ('{}')");
    await db.query("insert into jobs (kind, url, payload) values ('import', 'https://shop.example/p/1', '{}')");
    await db.query("insert into ai_handoffs (provider, prompt, open_url, products) values ('anthropic', 'invented', 'https://claude.ai/new', '[]')");
  });
  const mine = await withOwner(database, a.claims, (db) => db.query<{ n: number }>('select count(*)::int as n from garments'));
  check('A reads their own garment', mine[0]!.n === 1, mine);

  const seen: string[] = [];
  for (const t of tables) {
    const [row] = await withOwner(database, b.claims, (db) => db.query<{ n: number }>(`select count(*)::int as n from app.${t.name} where owner_id <> $1`, [b.id]));
    if (row!.n) seen.push(t.name);
  }
  check(`B sees no row of anyone else in any of the ${tables.length} tables`, seen.length === 0, seen);
  const changed = await withOwner(database, b.claims, async (db) => [
    ...await db.query("update garments set name = 'taken' where id = $1 returning id", [garment]), ...await db.query('delete from garments where id = $1 returning id', [garment]),
    ...await db.query('delete from garment_measurements where garment_id = $1 returning field', [garment]),
  ]);
  check('B cannot change or delete A\'s garment', changed.length === 0, changed);
  check('B cannot write a row in A\'s name', await refused(() => withOwner(database, b.claims, (db) => db.query("insert into garments (owner_id, name, category) values ($1, 'x', 'tshirt')", [a.id]))));
  check('B cannot attach anything to A\'s garment', await refused(() => withOwner(database, b.claims, (db) => db.query("insert into washes (garment_id, washed_on) values ($1, '2026-01-01')", [garment]))));
  check('B may use the same id without learning it is taken', !await refused(() => withOwner(database, b.claims, (db) => db.query("insert into garments (id, name, category) values ($1, 'B tee', 'tshirt')", [garment]))));
  check('the API\'s login alone cannot read a table', await refused(() => database.transaction((db) => db.query('select 1 from app.garments'))));
  check('an invented session is refused', await refused(() => withOwner(database, { ...a.claims, sessionId: randomUUID() }, (db) => db.query('select 1'))));
  check('A\'s session does not work for B\'s id', await refused(() => withOwner(database, { ...a.claims, userId: b.id }, (db) => db.query('select 1'))));

  const direct = await fetch(`${s.url}/rest/v1/garments?select=*`, { headers: { apikey: s.keys.anon, authorization: `Bearer ${a.token}`, 'accept-profile': 'app' } });
  check('the tables cannot be reached through the public data address', !direct.ok, direct.status);
  const calls = await Promise.all([rpc(a.token, 'claim_job', { p_job: randomUUID(), p_worker: 'x' }), rpc(a.token, 'claim_browser_job', { p_worker: 'x' }), rpc(a.token, 'complete_job', { p_job: randomUUID(), p_lease: randomUUID(), p_result: {} }),
    rpc(a.token, 'fail_job', { p_job: randomUUID(), p_lease: randomUUID(), p_code: 'x', p_message: 'x' }), rpc(s.keys.anon, 'claim_job', { p_job: randomUUID(), p_worker: 'x' })]);
  check('a signed-in person cannot take jobs from the queue', calls.every((c) => c === 401 || c === 403 || c === 404), calls);

  // The smallest valid JPEG header is enough for storage, which does not decode pictures.
  const picture = new Blob([Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')], { type: 'image/jpeg' });
  const photo = `${a.id}/${randomUUID()}.jpg`;
  const up = await a.client.storage.from('photos').upload(photo, picture, { contentType: 'image/jpeg' });
  check('A adds a photo', !up.error, up.error?.message);
  check('B cannot open A\'s photo', !!(await b.client.storage.from('photos').download(photo)).error);
  check('B cannot get a link to A\'s photo', !!(await b.client.storage.from('photos').createSignedUrl(photo, 60)).error);
  check('B cannot list A\'s photos', ((await b.client.storage.from('photos').list(a.id)).data ?? []).length === 0);
  check('B cannot add a photo to A\'s folder', !!(await b.client.storage.from('photos').upload(`${a.id}/${randomUUID()}.jpg`, picture, { contentType: 'image/jpeg' })).error);
  await b.client.storage.from('photos').remove([photo]);
  check('B cannot delete A\'s photo', !(await a.client.storage.from('photos').download(photo)).error);
  check('A\'s photo has no public address', !(await fetch(`${s.url}/storage/v1/object/public/photos/${photo}`)).ok);
  const signed = await a.client.storage.from('photos').createSignedUrl(photo, 2);
  check('A\'s own link works', !!signed.data && (await fetch(signed.data.signedUrl)).ok, signed.error?.message);
  await new Promise((r) => setTimeout(r, 3500));
  check('and stops working after its time', !!signed.data && !(await fetch(`${signed.data.signedUrl}&again=1`)).ok);
  check('a file that is not a picture is refused', !!(await a.client.storage.from('photos').upload(`${a.id}/${randomUUID()}.jpg`, new Blob(['<html>']), { contentType: 'text/html' })).error);

  // The service may drop the first connection while it wakes up, and the client then tries again. So a first error proves nothing either way.
  const listen = async (who: Person, topic: string, seconds: number) => {
    const log = { joined: false, states: [] as string[], heard: [] as unknown[] };
    await who.client.realtime.setAuth(who.token);
    await new Promise<void>((done) => {
      setTimeout(done, seconds * 1000);
      who.client.channel(topic, { config: { private: true } }).on('broadcast', { event: 'change' }, (m) => log.heard.push(m.payload)).subscribe((state, error) => {
        log.states.push(error ? `${state}: ${error.message}` : state);
        if (state === 'SUBSCRIBED') { log.joined = true; done(); }
      });
    });
    return log;
  };
  const own = await listen(a, `owner:${a.id}`, 30);
  check('A can listen for their own changes', own.joined, own.states);
  const foreign = await listen(b, `owner:${a.id}`, 15);
  check('B cannot listen to A\'s changes, and is told so', !foreign.joined && foreign.states.some((t) => /unauthorized|permission/i.test(t)), foreign.states);
  await withOwner(database, a.claims, (db) => db.query("update garments set name = 'Invented tee 2' where id = $1", [garment]));
  await new Promise((r) => setTimeout(r, 4000));
  check('A hears that a garment changed, without its content', own.heard.length === 1 && !JSON.stringify(own.heard).includes('Invented'), own.heard);
  check('B hears nothing', foreign.heard.length === 0, foreign.heard);
  if (own.states.length > 1) console.log(`      A connected at the second try: ${own.states.join(' | ')}`);
  await Promise.all([a.client.removeAllChannels(), b.client.removeAllChannels()]);

  await a.client.auth.signOut({ scope: 'local' });
  check('after signing out, A\'s old token is refused at once', await refused(() => withOwner(database, a.claims, (db) => db.query('select 1'))));
  check('and opens no photo', !!(await fetch(`${s.url}/storage/v1/object/authenticated/photos/${photo}`, { headers: { apikey: s.keys.anon, authorization: `Bearer ${a.token}` } }).then((r) => (r.ok ? null : r.status))));
  await admin.storage.from('photos').remove([photo]);
} finally {
  for (const id of made) {
    const gone = await admin.auth.admin.deleteUser(id);
    if (gone.error) check(`the invented account ${id} was removed`, false, gone.error.message);
  }
  const { rows } = await owner.query<{ name: string }>("select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind = 'r'");
  let left = 0;
  for (const t of rows) left += (await owner.query<{ n: number }>(`select count(*)::int as n from app.${t.name} where owner_id = any($1)`, [made])).rows[0]!.n;
  const { rows: [files] } = await owner.query<{ n: number }>("select count(*)::int as n from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = any($1)", [made]);
  check('removing both accounts leaves no row and no file behind', left === 0 && files!.n === 0, { left, files: files!.n });
  await owner.end();
  await database.close();
}
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
