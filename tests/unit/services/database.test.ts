import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { attempt, countAttempt, trial, type Db } from '@/server/db/db';
import { openTestDatabase, type Person, type TestDatabase } from './support/database';

let db: TestDatabase;
let a: Person;
let b: Person;
const ids: Record<string, string> = {};

/** One row in every table, so no table can be left out of the checks below. */
async function fill(on: Db): Promise<void> {
  const add = async (table: string, values: Record<string, unknown>) => {
    const keys = Object.keys(values);
    const [row] = await on.query<{ id?: string }>(`insert into ${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, Object.values(values));
    if (row?.id) ids[table] = row.id;
  };
  await add('body_snapshots', { label: 'Mine', data: '{}' });
  await add('garments', { name: 'Tee', category: 'tshirt' });
  await add('garment_measurements', { garment_id: ids.garments, field: 'chest', cm: 51, original_value: 51, original_unit: 'cm', method: 'flat_rested', landmark: 'same', reliability: 'owner_measured' });
  await add('wears', { garment_id: ids.garments, worn_on: '2026-01-01' });
  await add('washes', { garment_id: ids.garments, washed_on: '2026-01-01' });
  await add('photos', { garment_id: ids.garments, bytes: 10 });
  await add('products', { title: 'Shop tee', canonical_url: 'https://shop.example/tee' });
  await add('product_evidence', { product_id: ids.products, field: 'title', value: 'Shop tee', reliability: 'retailer_product' });
  await add('product_variants', { product_id: ids.products, size: 'M' });
  await add('product_measurements', { product_id: ids.products, size: 'M', field: 'chest', cm: 51, original_value: 51, original_unit: 'cm', method: 'unstated', landmark: 'unknown', reliability: 'manual', origin: 'manual' });
  await add('product_body_ranges', { product_id: ids.products, size: 'M', measure: 'chest', min_cm: 90, max_cm: 95, origin: 'paste' });
  await add('predictions', { product_id: ids.products, product_title: 'Shop tee', size: 'M', engine_version: '1', settings_version: 1, input: '{}', result: '{}' });
  await add('saved_items', { product_id: ids.products, size: 'M', prediction_id: ids.predictions });
  await add('outcomes', { prediction_id: ids.predictions, product_id: ids.products, product_title: 'Shop tee', size: 'M', decision: 'kept', happened_on: '2026-01-01', predicted_first: true, garment_id: ids.garments });
  await add('settings_versions', { number: 1, reason: 'Start', settings: '{}' });
  await add('suggestion_decisions', { suggestion_id: 'x', decision: 'dismissed', suggestion: '{}' });
  await add('preferences', { data: '{}' });
  await add('seed_items', { seed_key: 'x', kind: 'body', entity_id: 'x' });
  await add('jobs', { kind: 'import', url: 'https://shop.example/tee' });
  await add('searches', { id: ids.jobs, text: 'navy tee', query: '{}' });
  await add('ai_handoffs', { provider: 'openai', products: '[]', prompt: 'x', open_url: 'https://chat.example' });
  await add('idempotency_keys', { key: randomUUID(), endpoint: 'POST /x', body_hash: 'x' });
  await add('import_audits', { format: 'forma-export', mode: 'merge', counts: '{}' });
  await add('deletions', { table_name: 'garments', record_id: randomUUID() });
}
const tables = async () => (await db.admin.query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE' order by 1")).map((t) => t.name);
const count = async (on: Db, table: string) => (await on.query<{ n: number }>(`select count(*)::int as n from ${table}`))[0]!.n;

beforeAll(async () => {
  db = await openTestDatabase();
  [a, b] = [await db.person(), await db.person()];
  await a.run(fill);
}, 60_000);
afterAll(() => db.close());

describe('every table', () => {
  test('has an owner, forced row security, a version, and one policy for signed-in people', async () => {
    const names = await tables();
    expect(names.length).toBeGreaterThan(20);
    for (const name of names) {
      const columns = await db.admin.query<{ column_name: string; is_nullable: string; column_default: string | null; data_type: string }>("select * from information_schema.columns where table_schema = 'app' and table_name = $1", [name]);
      const owner = columns.find((c) => c.column_name === 'owner_id');
      expect(owner, name).toMatchObject({ is_nullable: 'NO', column_default: 'auth.uid()' });
      for (const c of ['version', 'created_at', 'updated_at']) expect(columns.map((x) => x.column_name), name).toContain(c);
      expect(columns.filter((c) => c.data_type === 'timestamp without time zone'), name).toEqual([]);
      const [flags] = await db.admin.query("select relrowsecurity as on, relforcerowsecurity as forced from pg_class where oid = ('app.' || $1)::regclass", [name]);
      expect(flags, name).toEqual({ on: true, forced: true });
      expect(await db.admin.query("select roles::text as roles from pg_policies where schemaname = 'app' and tablename = $1", [name]), name).toEqual([{ roles: '{authenticated}' }]);
    }
  });
  test('points only at rows of the same owner', async () => {
    const keys = await db.admin.query<{ name: string; def: string }>("select conrelid::regclass::text as name, pg_get_constraintdef(oid) as def from pg_constraint where contype = 'f' and connamespace = 'app'::regnamespace");
    for (const k of keys) expect(k.def, k.name).toMatch(/^FOREIGN KEY \(owner_id(,|\) REFERENCES auth\.users\(id\) ON DELETE CASCADE$)/);
  });
  test('is closed to a second account: no reading, counting, changing or deleting', async () => {
    for (const name of await tables()) {
      expect(await a.run((on) => count(on, name)), `${name}: the first account has a row`).toBeGreaterThan(0);
      expect(await b.run((on) => count(on, name)), name).toBe(0);
      const changed = await b.run((on) => on.query(name === 'predictions' ? 'select 1 from predictions' : `update ${name} set created_at = now() returning 1`));
      expect(changed, name).toEqual([]);
      expect(await b.run((on) => on.query(`delete from ${name} returning 1`)), name).toEqual([]);
      expect(await a.run((on) => count(on, name)), name).toBeGreaterThan(0);
    }
  });
  test('refuses a row written in another owner’s name', async () => {
    for (const name of await tables()) {
      await expect(b.run((on) => on.query(`insert into ${name} (owner_id) values ($1)`, [a.claims.userId])), name).rejects.toThrow(/row-level security|null value/);
    }
    // With every required value present, row security alone is what refuses it.
    await expect(b.run((on) => on.query("insert into garments (owner_id, name, category) values ($1, 'Stolen', 'tshirt')", [a.claims.userId]))).rejects.toThrow(/row-level security/);
    await b.run((on) => on.query("insert into preferences (data) values ('{}')"));
    await expect(b.run((on) => on.query('update preferences set owner_id = $1', [a.claims.userId]))).rejects.toThrow(/change hands|row-level security/);
  });
  test('cannot be attached to another owner’s rows', async () => {
    const attach: [string, unknown[]][] = [
      ["insert into wears (garment_id, worn_on) values ($1, '2026-01-01')", [ids.garments]],
      ["insert into washes (garment_id, washed_on) values ($1, '2026-01-01')", [ids.garments]],
      ['insert into photos (garment_id, bytes) values ($1, 1)', [ids.garments]],
      ["insert into garment_measurements (garment_id, field, cm, original_value, original_unit, method, landmark, reliability) values ($1, 'hem', 1, 1, 'cm', 'unstated', 'same', 'manual')", [ids.garments]],
      ["insert into product_variants (product_id, size) values ($1, 'L')", [ids.products]],
      ["insert into product_evidence (product_id, field, value, reliability) values ($1, 'x', 'x', 'manual')", [ids.products]],
      ["insert into product_body_ranges (product_id, size, measure, min_cm, max_cm, origin) values ($1, 'L', 'chest', 1, 2, 'paste')", [ids.products]],
      ["insert into product_measurements (product_id, size, field, cm, original_value, original_unit, method, landmark, reliability, origin) values ($1, 'L', 'hem', 1, 1, 'cm', 'unstated', 'same', 'manual', 'manual')", [ids.products]],
      ["insert into saved_items (product_id, size, prediction_id) values ($1, 'L', $2)", [ids.products, ids.predictions]],
      ["insert into outcomes (prediction_id, product_id, product_title, size, decision, happened_on, predicted_first) values ($1, $2, 'x', 'M', 'kept', '2026-01-01', true)", [ids.predictions, ids.products]],
      ["insert into jobs (kind, product_id) values ('refresh', $1)", [ids.products]],
    ];
    for (const [text, params] of attach) await expect(b.run((on) => on.query(text, params)), text).rejects.toThrow(/foreign key/);
  });
  test('an id that another owner uses is free to use, so it gives nothing away', async () => {
    await b.run((on) => on.query("insert into garments (id, name, category) values ($1, 'Same id', 'tshirt')", [ids.garments]));
    expect(await a.run((on) => on.query('select name from garments where id = $1', [ids.garments]))).toEqual([{ name: 'Tee' }]);
    await b.run((on) => on.query('delete from garments'));
    expect(await a.run((on) => count(on, 'garments'))).toBe(1);
  });
});

describe('roles', () => {
  test('anon, the service role and the API’s own role can read no table', async () => {
    for (const role of ['anon', 'service_role', 'api_login'] as const) {
      for (const name of [...(await tables()).map((t) => `app.${t}`), 'guard.attempts']) {
        await expect(db.as(role, null, (on) => on.query(`select 1 from ${name}`)), `${role} ${name}`).rejects.toThrow(/permission denied/);
      }
    }
    expect(await db.as('anon', null, (on) => on.query('select 1 from storage.objects'))).toEqual([]);
  });
  test('the API’s own role can become nobody but a signed-in person', async () => {
    for (const role of ['service_role', 'postgres', 'anon']) await expect(db.transaction((on) => on.query(`set local role ${role}`)), role).rejects.toThrow(/permission denied/);
    await expect(db.transaction((on) => on.query('select app.session_live()'))).rejects.toThrow(/permission denied/);
  });
  test('a signed-in token cannot run the job functions, and neither can anon', async () => {
    const claims = { sub: a.claims.userId, session_id: a.claims.sessionId, role: 'authenticated' };
    const calls = [
      [`select public.claim_job('${ids.jobs}', 'me')`], ["select public.claim_browser_job('me')"], [`select public.heartbeat_job('${ids.jobs}', '${randomUUID()}')`],
      [`select public.complete_job('${ids.jobs}', '${randomUUID()}', '{}')`], [`select public.fail_job('${ids.jobs}', '${randomUUID()}', 'failed', 'x')`],
      [`select public.progress_job('${ids.jobs}', '${randomUUID()}', '{}', 'x', 60)`],
      [`select app.start_job('${a.claims.userId}', '${ids.jobs}', 'me', 60)`], ["select guard.count_attempt('x', 1, 1)"],
    ] as const;
    for (const [text] of calls) {
      await expect(db.as('authenticated', claims, (on) => on.query(text)), text).rejects.toThrow(/permission denied/);
      await expect(db.as('anon', null, (on) => on.query(text)), text).rejects.toThrow(/permission denied/);
    }
  });
  test('every function that runs with more rights has a fixed search path, and is not open to everyone', async () => {
    const found = await db.admin.query<{ name: string; definer: boolean; config: string | null; open: boolean }>(`
      select n.nspname || '.' || p.proname as name, p.prosecdef as definer, p.proconfig::text as config, has_function_privilege('anon', p.oid, 'execute') as open
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('app', 'guard', 'public')`);
    expect(found.length).toBeGreaterThan(12);
    for (const f of found) {
      expect(f.config, f.name).toContain('search_path=');
      expect(f.open, f.name).toBe(false);
    }
  });
});

describe('sessions', () => {
  test('signing out closes every table at once, even for a token that has not run out', async () => {
    const p = await db.person();
    const claims = { sub: p.claims.userId, session_id: p.claims.sessionId, role: 'authenticated' };
    await p.run((on) => on.query("insert into garments (name, category) values ('Tee', 'tshirt')"));
    const direct = () => db.as('authenticated', claims, (on) => count(on, 'app.garments'));
    expect(await direct()).toBe(1);
    await db.admin.query('delete from auth.sessions where id = $1', [p.claims.sessionId]);
    await expect(p.run((on) => count(on, 'garments'))).rejects.toThrow(/signed out/);
    expect(await direct()).toBe(0);
  });
  test('a session belongs to one person', async () => {
    const mixed = { sub: b.claims.userId, session_id: a.claims.sessionId };
    expect(await db.as('authenticated', mixed, (on) => on.query('select app.session_live() as live'))).toEqual([{ live: false }]);
  });
  test('nothing about one person is left on the connection for the next', async () => {
    await a.run((on) => count(on, 'garments'));
    await expect(db.transaction((on) => on.query('select 1 from app.garments'))).rejects.toThrow(/permission denied/);
  });
});

describe('records', () => {
  test('the version goes up with every change, whatever the writer says', async () => {
    const rows = await a.run(async (on) => {
      await on.query('update garments set name = $1, version = 99 where id = $2', ['Better tee', ids.garments]);
      return on.query('select version, name from garments where id = $1', [ids.garments]);
    });
    expect(rows).toEqual([{ version: 2, name: 'Better tee' }]);
  });
  test('a prediction cannot be changed by anyone', async () => {
    await expect(a.run((on) => on.query("update predictions set size = 'L'"))).rejects.toThrow(/permission denied/);
    await expect(db.admin.query("update app.predictions set size = 'L'")).rejects.toThrow(/cannot be changed/);
  });
  test('a deleted record cannot be written again, and its parts are remembered too', async () => {
    const id = randomUUID();
    const wear = randomUUID();
    await a.run((on) => on.query("insert into garments (id, name, category) values ($1, 'Gone', 'tshirt')", [id]));
    await a.run((on) => on.query("insert into wears (id, garment_id, worn_on) values ($1, $2, '2026-01-01')", [wear, id]));
    await a.run((on) => on.query('delete from garments where id = $1', [id]));
    expect((await a.run((on) => on.query<{ record_id: string }>('select record_id from deletions'))).map((d) => d.record_id)).toEqual(expect.arrayContaining([id, wear]));
    await expect(a.run((on) => on.query("insert into garments (id, name, category) values ($1, 'Back', 'tshirt')", [id]))).rejects.toThrow(/was deleted/);
    expect(await a.run((on) => on.query("update garments set name = 'Back' where id = $1 returning 1", [id]))).toEqual([]);
  });
  test('removing the person removes every row, and nothing stays behind', async () => {
    const p = await db.person();
    await p.run(fill);
    await db.admin.query('delete from auth.users where id = $1', [p.claims.userId]);
    for (const name of await tables()) expect(await db.admin.query(`select 1 from app.${name} where owner_id = $1`, [p.claims.userId]), name).toEqual([]);
    await a.run((on) => on.query('delete from saved_items')).then(() => a.run((on) => on.query('delete from outcomes')));
  });
});

describe('live updates', () => {
  const messages = (p: Person) => db.admin.query<{ payload: Record<string, unknown>; private: boolean }>('select payload, private from realtime.messages where topic = $1 order by id', [`owner:${p.claims.userId}`]);
  test('say which record changed and nothing about what it says', async () => {
    const p = await db.person();
    const [g] = await p.run((on) => on.query<{ id: string }>("insert into garments (name, category, notes) values ('Secret tee', 'tshirt', 'Private') returning id"));
    expect(await messages(p)).toEqual([{ payload: { table: 'garments', id: g!.id, version: 1 }, private: true }]);
  });
  test('reach only their owner', async () => {
    const listen = (p: Person, topic: string) => db.as('authenticated', { sub: p.claims.userId, session_id: p.claims.sessionId }, async (on) => {
      await on.query("select set_config('realtime.topic', $1, true)", [topic]);
      return count(on, 'realtime.messages');
    });
    expect(await listen(a, `owner:${a.claims.userId}`)).toBeGreaterThan(0);
    expect(await listen(b, `owner:${a.claims.userId}`)).toBe(0);
    await expect(db.as('authenticated', { sub: b.claims.userId, session_id: b.claims.sessionId }, (on) => on.query("insert into realtime.messages (topic, extension) values ($1, 'broadcast')", [`owner:${a.claims.userId}`]))).rejects.toThrow(/row-level security/);
  });
  test('a heartbeat is not news, a new state is', async () => {
    const p = await db.person();
    const [j] = await p.run((on) => on.query<{ id: string }>("insert into jobs (kind, url) values ('import', 'https://shop.example/x') returning id"));
    const [claimed] = await db.as('service_role', null, (on) => on.query<{ job: { lease: string } }>('select public.claim_job($1, $2) as job', [j!.id, 'edge']));
    const before = (await messages(p)).length;
    await db.as('service_role', null, (on) => on.query('select public.heartbeat_job($1, $2)', [j!.id, claimed!.job.lease]));
    expect(await messages(p)).toHaveLength(before);
    await db.as('service_role', null, (on) => on.query('select public.complete_job($1, $2, $3)', [j!.id, claimed!.job.lease, '{}']));
    expect((await messages(p)).length).toBe(before + 1);
  });
});

describe('photos in storage', () => {
  const as = (p: Person, text: string, params: unknown[] = []) => db.as('authenticated', { sub: p.claims.userId, session_id: p.claims.sessionId }, (on) => on.query(text, params));
  test('belong to the folder of their owner, and the folder is private', async () => {
    const name = `${a.claims.userId}/${randomUUID()}.jpg`;
    await as(a, "insert into storage.objects (bucket_id, name) values ('photos', $1)", [name]);
    expect(await as(a, 'select name from storage.objects')).toEqual([{ name }]);
    expect(await as(b, 'select name from storage.objects')).toEqual([]);
    expect(await as(b, 'delete from storage.objects returning 1')).toEqual([]);
    await expect(as(b, "insert into storage.objects (bucket_id, name) values ('photos', $1)", [`${a.claims.userId}/x.jpg`])).rejects.toThrow(/row-level security/);
    expect(await db.admin.query("select public from storage.buckets where id = 'photos'")).toEqual([{ public: false }]);
  });
});

describe('work that may fail', () => {
  const count = async (on: Db) => (await on.query('select 1 from searches')).length;
  const add = (on: Db) => on.query("insert into searches (id, text, query) values ($1, 'x', '{}')", [randomUUID()]);
  test('is undone whole, also when something inside it failed and was caught before', async () => {
    const someone = await db.person();
    await someone.run(async (on) => {
      const outer = await attempt(on, async () => {
        await add(on);
        expect((await attempt(on, async () => { await add(on); throw new Error('inner'); })).ok).toBe(false);
        expect(await count(on)).toBe(1);
        throw new Error('outer');
      });
      expect(outer.ok).toBe(false);
      expect(await count(on)).toBe(0);
    });
  });
  test('can be tried without changing anything', async () => {
    const someone = await db.person();
    await someone.run(async (on) => {
      expect(await trial(on, async () => { await add(on); return count(on); })).toBe(1);
      expect(await count(on)).toBe(0);
      await expect(trial(on, async () => { throw new Error('real'); })).rejects.toThrow('real');
    });
  });
});

describe('sign-in attempts', () => {
  test('are allowed up to the limit, then told how long to wait', async () => {
    const tries = [];
    for (let i = 0; i < 4; i++) tries.push(await countAttempt(db, 'bucket', 3, 600));
    expect(tries.slice(0, 3)).toEqual([0, 0, 0]);
    expect(tries[3]).toBeGreaterThan(590);
    expect(await countAttempt(db, 'other', 3, 600)).toBe(0);
    await db.admin.query("update guard.attempts set starts_at = now() - interval '11 minutes'");
    expect(await countAttempt(db, 'bucket', 3, 600)).toBe(0);
  });
});
