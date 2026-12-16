import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { exportFile, exportTables, importAny, type ImportReport, type Mode } from '@/server/services/exchange';
import { stableId } from '@/server/services/frankiefit';
import { Problem } from '@/server/services/problem';
import { openTestDatabase, type Person, type TestDatabase } from '../services/support/database';
import { frankieFitExport } from '../services/support/frankiefit';
import { memoryPhotos } from '../services/support/things';

// The whole tool, in the Node it needs, against the real import code and the real SQL. Only the HTTP layer and the sign-in are stand-ins.
// Set FORMA_SQLITE_NODE to a Node of 22.13 or newer when the tests themselves run in an older one.
const [major, minor] = process.versions.node.split('.').map(Number) as [number, number];
const NODE = major > 22 || (major === 22 && minor >= 13) ? process.execPath : process.env.FORMA_SQLITE_NODE;
const MIGRATIONS = path.resolve('reference/phase1/migrations');
const TOOL = path.resolve('scripts/migrate-local/index.mjs');
const BUILD = `
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
const [file, migrations, data] = process.argv.slice(2);
const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF; PRAGMA wal_autocheckpoint = 0');
for (const f of readdirSync(migrations).sort()) db.exec(readFileSync(migrations + '/' + f, 'utf8'));
for (const [table, rows] of Object.entries(JSON.parse(readFileSync(data, 'utf8')))) for (const row of rows) {
  const keys = Object.keys(row);
  db.prepare('INSERT INTO ' + table + ' (' + keys.join(', ') + ') VALUES (' + keys.map(() => '?').join(', ') + ')').run(...keys.map((k) => row[k]));
}
// Ends without closing, as the running app would look: the newest records are still in the -wal file.
process.kill(process.pid, 'SIGKILL');
`;

interface Run { code: number | null; out: string; err: string }
function start(args: string[], cwd: string, input = '123456\n'): Promise<Run> {
  return new Promise((done) => {
    const child = spawn(NODE!, args, { cwd });
    const r: Run = { code: null, out: '', err: '' };
    child.stdout.on('data', (d: Buffer) => { r.out += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { r.err += d.toString(); });
    child.on('close', (code) => done({ ...r, code }));
    child.stdin.end(input);
  });
}

describe.skipIf(!NODE || !existsSync(MIGRATIONS))('moving a FrankieFit database', { timeout: 60_000 }, () => {
  let database: TestDatabase;
  let me: Person;
  let api: Server;
  let site: string;
  let home: string;
  let source: string;
  let calls: string[] = [];
  let keys: unknown[] = [];
  let breakAt = '';
  const photos = memoryPhotos();
  const folder = () => photos.folder(me.claims.userId);
  const sums = () => readdirSync(path.dirname(source)).filter((f) => f.startsWith('frankiefit')).sort().map((f) => `${f} ${createHash('sha256').update(readFileSync(path.join(path.dirname(source), f))).digest('hex')}`);

  async function importing(body: { mode: Mode; dryRun: boolean; file: unknown }): Promise<object> {
    let report: ImportReport | undefined;
    class Undo extends Error {}
    await me.run(async (db) => {
      report = await importAny(db, body.file, body.mode, folder(), body.dryRun);
      if (body.dryRun) throw new Undo();
    }).catch((e: unknown) => { if (!(e instanceof Undo)) throw e; });
    return { dryRun: body.dryRun, counts: report!.counts, problems: report!.problems };
  }
  async function answer(what: string, body: Record<string, unknown>, signedIn: boolean): Promise<[number, object]> {
    if (what === 'POST /auth/code') return [200, { ok: true }];
    if (what === 'POST /auth/verify') return body.code === '123456' && body.client === 'native' ? [200, { me: {}, tokens: { accessToken: 'invented-token' } }] : [400, { error: { code: 'invalid', message: 'x' } }];
    if (!signedIn) return [401, { error: { code: 'signed_out', message: 'x' } }];
    if (what === 'GET /export') return [200, await exportFile(await me.run(exportTables), folder())];
    if (what === 'POST /import') return [200, await importing(body as Parameters<typeof importing>[0])];
    const [, where, id] = /^DELETE \/(\w+)\/([\w-]+)$/.exec(what) ?? [];
    if (!where) return [200, { ok: true }];
    const table = ({ saved: 'saved_items', body: 'body_snapshots' } as Record<string, string>)[where] ?? where;
    const gone = await me.run((db) => db.query(`delete from ${table} where id = $1 returning id`, [id]));
    return gone.length ? [200, { ok: true }] : [404, { error: { code: 'not_found', message: 'x' } }];
  }

  beforeAll(async () => {
    database = await openTestDatabase();
    api = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (d: Buffer) => parts.push(d)).on('end', async () => {
        const what = `${req.method} ${req.url!.replace('/api/v1', '')}`;
        calls.push(what);
        if (what === 'POST /import') keys.push(req.headers['idempotency-key']);
        if (breakAt === what) {
          breakAt = '';
          return void res.destroy();
        }
        const sent = Buffer.concat(parts);
        const body = sent.length ? (JSON.parse((req.headers['content-encoding'] === 'gzip' ? gunzipSync(sent) : sent).toString()) as Record<string, unknown>) : {};
        const [status, reply] = await answer(what, body, req.headers.authorization === 'Bearer invented-token').catch((e: unknown): [number, object] => [e instanceof Problem ? 400 : 500, { error: { code: e instanceof Problem ? e.code : 'failed', message: String(e) } }]);
        res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(reply));
      });
    });
    await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
    site = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

    home = mkdtempSync(path.join(tmpdir(), 'forma-move-'));
    const picture = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#336699' } }).jpeg().toBuffer();
    const old = frankieFitExport(picture);
    mkdirSync(path.join(home, 'old/photos'), { recursive: true });
    writeFileSync(path.join(home, 'old/photos/front.jpg'), picture);
    writeFileSync(path.join(home, 'build.mjs'), BUILD);
    writeFileSync(path.join(home, 'tables.json'), JSON.stringify(old.tables));
    source = path.join(home, 'old/frankiefit.sqlite');
    await start([path.join(home, 'build.mjs'), source, MIGRATIONS, path.join(home, 'tables.json')], home);
  }, 60_000);
  afterAll(async () => {
    api?.closeAllConnections();
    api?.close();
    await database?.close();
    if (home) rmSync(home, { recursive: true, force: true });
  });
  beforeEach(async () => {
    me = await database.person();
    photos.files.clear();
    calls = [];
    keys = [];
    breakAt = '';
    rmSync(path.join(home, 'data'), { recursive: true, force: true });
  });
  const tool = (...args: string[]) => start([TOOL, ...args], home);
  const signedIn = (...args: string[]) => tool(...args, '--to', site, '--email', 'someone@example.test');
  const count = async (table: string) => Number((await me.run((db) => db.query<{ n: string }>(`select count(*) as n from ${table}`)))[0]!.n);
  const everything = async () => Promise.all(['garments', 'products', 'predictions', 'saved_items', 'outcomes', 'photos', 'body_snapshots'].map(count));
  const runIn = (r: Run) => /Run (\S+)/.exec(r.out)![1]!;

  test('the test database has records that are only in the -wal file', () => expect(existsSync(`${source}-wal`)).toBe(true));

  test('counts without sending anything, and leaves the original as it was', async () => {
    const before = sums();
    const r = await tool(source);
    expect([r.code, r.err, calls]).toEqual([0, '', []]);
    expect(r.out).toMatch(/garments\s+2\n/);
    expect(r.out).toMatch(/outcomes\s+1\n/);
    expect(sums()).toEqual(before);
  });

  test('without --apply it only asks what would be added', async () => {
    const r = await signedIn(source);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(/What Forma would add[\s\S]*garments\s+2 of 2/);
    expect(r.out).toMatch(/photos\s+1 to send/);
    expect(await everything()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(existsSync(path.join(home, 'data'))).toBe(false);
    expect(calls.at(-1)).toBe('POST /auth/signout');
  });

  test('moves everything once, and a second run adds nothing', async () => {
    const before = sums();
    const first = await signedIn(source, '--apply');
    expect(first.code, first.err).toBe(0);
    expect(await everything()).toEqual([2, 1, 1, 1, 1, 1, 1]);
    expect(photos.files.size).toBe(1);
    expect(sums()).toEqual(before);
    const second = await signedIn(source, '--apply');
    expect(second.out).toMatch(/garments\s+0 of 2, 2 already there/);
    expect(await everything()).toEqual([2, 1, 1, 1, 1, 1, 1]);
    // The second run added nothing, so undoing it takes nothing away.
    await signedIn('--undo', runIn(second));
    expect(await everything()).toEqual([2, 1, 1, 1, 1, 1, 1]);
  });

  test('prints counts and never what is in the records', async () => {
    const all = [await tool(source), await signedIn(source), await signedIn(source, '--apply')].map((r) => r.out + r.err).join('\n');
    for (const value of ['Alpha Cotton', 'Fixture Mill', 'Bought later', 'shop.example', 'Page tee', 'Dinner', 'For spring', 'Alder', 'someone@', '123456', 'invented-token', 'front.jpg']) expect(all).not.toContain(value);
    const [record] = readdirSync(path.join(home, 'data/migrations'));
    expect(Object.keys(JSON.parse(readFileSync(path.join(home, 'data/migrations', record!), 'utf8')) as object)).toEqual(['run', 'site', 'at', 'added']);
  });

  test('undo takes out what the run added and nothing else, and the move can be made again', async () => {
    const own = crypto.randomUUID();
    await me.run((db) => db.query("insert into garments (id, name, category) values ($1, 'Mine', 'tshirt')", [own]));
    const run = runIn(await signedIn(source, '--apply'));
    const r = await signedIn('--undo', run);
    expect(r.code, r.err).toBe(0);
    expect(await everything()).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(r.out).toContain('earlier predictions stay');
    expect((await signedIn('--undo', run)).out).toMatch(/garments\s+0 removed/);
    await signedIn(source, '--apply');
    expect((await everything()).slice(0, 2)).toEqual([3, 1]);
  });

  test('a broken connection is tried again with the same key', async () => {
    breakAt = 'POST /import';
    const r = await signedIn(source, '--apply');
    expect(r.code, r.err).toBe(0);
    expect((await everything())[0]).toBe(2);
    // The records twice, then the pictures as a request of their own.
    expect(keys).toHaveLength(3);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect([keys[1] === keys[0], keys[2] === keys[0]]).toEqual([true, false]);
  });

  test.each([
    [[], 'Name one database file'], [['missing.sqlite'], 'no file'], [['build.mjs'], 'could not be read as a database'], [['x', '--apply'], 'Say which Forma'], [['x', '--to', 'http://forma.example', '--email', 'a@b.example'], 'https address'],
    [['x', '--to', 'https://forma.example'], 'who you are'], [['--undo', '../x', '--to', 'http://localhost:1', '--email', 'a@b.example'], 'no run with that id'],
  ])('refuses %j in plain words', async (args, words) => {
    const r = await tool(...args);
    expect(r.code).toBe(1);
    expect(r.err).toContain(words);
    expect(r.err).not.toMatch(/\bat .*:\d+/);
  });

  test('gives old ids the same new ids as the server does', async () => {
    const { stableId: mine } = (await import(/* @vite-ignore */ `${TOOL}`)) as { stableId(text: string): string };
    for (const text of ['old-tee', '00000000-0000-4000-8000-00000000000A', 'é', '', 'waist-low-44.5-47']) expect(mine(text)).toBe(stableId(text));
  });
});
