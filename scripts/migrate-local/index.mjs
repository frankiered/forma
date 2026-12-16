// Moves a FrankieFit database from this computer into a Forma account. Needs Node 22.13 or newer, for its built-in SQLite.
//
//   node scripts/migrate-local/index.mjs <frankiefit.sqlite>                                     counts what is in it, and sends nothing
//   node scripts/migrate-local/index.mjs <frankiefit.sqlite> --to <address> --email <yours>      asks Forma what would be added
//   ... --apply                                                                                  adds it
//   node scripts/migrate-local/index.mjs --undo <run id> --to <address> --email <yours>          takes out what that run added
//
// The original file is never opened, only copied. Nothing but counts is printed. Running it again adds nothing twice.
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const TABLES = [
  'meta', 'seed_items', 'body_snapshots', 'garments', 'garment_measurements', 'wear_logs', 'wash_logs', 'photos', 'products', 'product_evidence', 'product_variants', 'product_measurements', 'product_body_ranges',
  'predictions', 'shortlist', 'comparisons', 'outcomes', 'settings_versions', 'suggestion_decisions',
];
/** What Forma can take out again, children first: the table here, the table in Forma, and the call. */
const UNDO = [['outcomes', 'outcomes', 'outcomes'], ['shortlist', 'saved_items', 'saved'], ['garments', 'garments', 'garments'], ['products', 'products', 'products'], ['body_snapshots', 'body_snapshots', 'body']];
const PHOTO = /^[\w-]+\.(jpg|png|webp)$/;
/** The host takes 4.4 MB in one request, and the API unpacks at most 40 MB. */
const MOST_SENT = 4_200_000;
const MOST_OPEN = 38_000_000;
const RUNS = path.resolve('data/migrations');

class Stop extends Error {}

/** The same rule as in src/server/services/frankiefit.ts, so the records can be found again. */
export function stableId(text) {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return text.toLowerCase();
  const h = createHash('sha256').update(text).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Copies the database and its unsaved part, and reads only the copy. */
async function readTables(file, folder) {
  const { DatabaseSync } = await import('node:sqlite').catch(() => { throw new Stop(`This needs Node 22.13 or newer. This is ${process.version}.`); });
  if (!existsSync(file)) throw new Stop('There is no file at that path.');
  const parts = ['', '-wal'].filter((end) => existsSync(file + end));
  const stamp = () => parts.map((end) => `${statSync(file + end).size} ${statSync(file + end).mtimeMs}`).join();
  const before = stamp();
  const copy = path.join(folder, 'copy.sqlite');
  for (const end of parts) copyFileSync(file + end, copy + end);
  if (stamp() !== before) throw new Stop('FrankieFit is still writing to that file. Close it and try again.');
  let db;
  try {
    db = new DatabaseSync(copy);
    if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw new Stop('That database is damaged, so nothing was sent.');
    const here = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
    if (TABLES.some((t) => !here.has(t))) throw new Stop('That is not a FrankieFit database.');
    return Object.fromEntries(TABLES.map((t) => [t, db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));
  } catch (error) {
    // SQLite's own words can repeat what is in the file.
    throw error instanceof Stop ? error : new Stop('That file could not be read as a database.');
  } finally {
    db?.close();
  }
}

function api(site) {
  let token = '';
  async function call(method, what, body) {
    const key = randomUUID();
    for (let tries = 0; ; tries++) {
      let r;
      try {
        r = await fetch(`${site}/api/v1${what}`, {
          method, redirect: 'error', signal: AbortSignal.timeout(120_000), body: body && gzipSync(JSON.stringify(body)),
          // The same key on a second try, so nothing can be done twice.
          headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json', 'content-encoding': 'gzip', 'idempotency-key': key }) },
        });
      } catch {
        if (tries < 2) continue;
        throw new Stop('Forma could not be reached. Run the same command again: nothing is added twice.');
      }
      const answer = await r.json().catch(() => ({}));
      if (r.ok) return answer;
      if (r.status === 429 && tries < 3) {
        await new Promise((done) => setTimeout(done, 1000 * Math.min(answer.error?.retryAfter ?? 5, 60)));
        continue;
      }
      // The message can repeat something from the file, so only the kind of problem is shown.
      throw Object.assign(new Stop(`Forma answered ${r.status} ${/^[a-z_]+$/.test(answer.error?.code ?? '') ? answer.error.code : ''}`.trim()), { status: r.status });
    }
  }
  return {
    call,
    async signIn(email) {
      await call('POST', '/auth/code', { email });
      const ask = createInterface({ input: process.stdin, output: process.stderr });
      const code = (await ask.question('The code from the email: ')).trim();
      ask.close();
      token = (await call('POST', '/auth/verify', { email, code, client: 'native' })).tokens.accessToken;
    },
    signOut: async () => token && call('POST', '/auth/signout', { everywhere: false }).catch(() => undefined),
  };
}

/** Pictures in groups that fit in one request. One that is too large by itself is counted, never dropped in silence. */
function photoGroups(tables, folder) {
  const groups = [];
  const left = { missing: 0, tooLarge: 0 };
  let room = 0;
  for (const row of tables.photos) {
    const file = path.join(folder, String(row.file_name));
    if (!PHOTO.test(String(row.file_name)) || !existsSync(file)) { left.missing++; continue; }
    const base64 = readFileSync(file).toString('base64');
    const size = gzipSync(base64).length + 1000;
    if (size > MOST_SENT) { left.tooLarge++; continue; }
    if (size > room) {
      groups.push({ rows: [], photos: [] });
      room = MOST_SENT;
    }
    room -= size;
    groups.at(-1).rows.push(row);
    groups.at(-1).photos.push({ file: row.file_name, base64 });
  }
  return { groups, left };
}

const file = (tables, photos = []) => ({ format: 'frankiefit-export', version: 1, exportedAt: new Date().toISOString(), tables, photos, photosLeftOut: 0 });
const line = (name, text) => console.log(`${name.padEnd(22)} ${text}`);
const idsIn = (saved, table) => new Set((saved.tables?.[table] ?? []).map((row) => row.id));

async function move(source, o) {
  const temp = mkdtempSync(path.join(tmpdir(), 'forma-migrate-'));
  try {
    const tables = await readTables(path.resolve(source), temp);
    const { groups, left } = photoGroups(tables, path.join(path.dirname(path.resolve(source)), 'photos'));
    console.log('In the FrankieFit database');
    for (const t of TABLES) line(t, tables[t].length);
    if (left.missing) console.log(`${left.missing} photos have no picture file and stay behind.`);
    if (left.tooLarge) console.log(`${left.tooLarge} photos are too large to send. Add them in Forma by hand.`);
    if (!o.site) return void console.log('Nothing was sent. Add --to and --email to ask Forma what it would add.');

    const records = file({ ...tables, photos: [] });
    const open = JSON.stringify(records).length;
    if (open > MOST_OPEN || gzipSync(JSON.stringify(records)).length > MOST_SENT) throw new Stop('There is more in this database than Forma takes in one piece.');
    await o.forma.signIn(o.email);
    const before = await o.forma.call('GET', '/export');

    let run = '';
    if (o.apply) {
      run = `${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
      // Written first, so a run that breaks off halfway can be undone too. It holds ids and nothing else.
      const added = Object.fromEntries(UNDO.map(([old, table]) => [table, tables[old].map((row) => stableId(String(row.id))).filter((id) => !idsIn(before, table).has(id))]));
      mkdirSync(RUNS, { recursive: true });
      writeFileSync(path.join(RUNS, `${run}.json`), JSON.stringify({ run, site: o.site, at: new Date().toISOString(), added }, null, 1));
      console.log(`Run ${run}`);
    }
    const r = await o.forma.call('POST', '/import', { mode: 'merge', dryRun: !o.apply, file: records });
    console.log(o.apply ? 'Added to Forma' : 'What Forma would add');
    for (const [name, c] of Object.entries(r.counts)) line(name, `${c.added} of ${c.found}, ${c.skipped} already there or left out`);
    for (const p of r.problems) console.log(p);

    const total = groups.reduce((n, g) => n + g.rows.length, 0);
    if (!o.apply) {
      if (total) line('photos', `${total} to send after the records`);
      return void console.log('Nothing was changed. Add --apply to do it.');
    }
    let sent = 0;
    // The seed keys come along, because a starting tee can have another id in Forma.
    for (const g of groups) sent += (await o.forma.call('POST', '/import', { mode: 'merge', dryRun: false, file: file({ seed_items: tables.seed_items, photos: g.rows }, g.photos) })).counts.photos?.added ?? 0;
    if (total) line('photos', `${sent} of ${total}, ${total - sent} already there or left out`);
    console.log(`Done. To take it out again: --undo ${run}`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

async function undo(run, o) {
  if (!/^[\w-]+$/.test(run) || !existsSync(path.join(RUNS, `${run}.json`))) throw new Stop(`There is no run with that id in ${RUNS}.`);
  const saved = JSON.parse(readFileSync(path.join(RUNS, `${run}.json`), 'utf8'));
  if (saved.site !== o.site) throw new Stop('That run went to another address.');
  await o.forma.signIn(o.email);
  for (const [, table, where] of UNDO) {
    let gone = 0;
    for (const id of saved.added[table] ?? []) {
      try {
        await o.forma.call('DELETE', `/${where}/${id}`);
        gone++;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    line(table, `${gone} removed`);
  }
  console.log('Fit settings, preferences and earlier predictions stay as they are.');
}

async function main() {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: { to: { type: 'string' }, email: { type: 'string' }, apply: { type: 'boolean', default: false }, undo: { type: 'string' } } });
  if ((positionals.length === 1) === Boolean(v.undo)) throw new Stop('Name one database file, or --undo with a run id.');
  if ((v.apply || v.undo) && !v.to) throw new Stop('Say which Forma to use with --to.');
  let site = '';
  if (v.to) {
    const url = URL.canParse(v.to) ? new URL(v.to) : null;
    if (!url || !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) || url.username) throw new Stop('--to has to be an https address.');
    if (!v.email) throw new Stop('Say who you are with --email.');
    site = url.origin;
  }
  const o = { site, email: v.email, apply: v.apply, forma: api(site) };
  try {
    await (v.undo ? undo(v.undo, o) : move(positionals[0], o));
  } finally {
    if (site) await o.forma.signOut();
  }
}

if (process.argv[1] && import.meta.url.endsWith('/scripts/migrate-local/index.mjs') && path.resolve(process.argv[1]).endsWith(path.join('migrate-local', 'index.mjs'))) {
  main().catch((error) => {
    console.error(error instanceof Stop || error.code?.startsWith('ERR_PARSE_ARGS') ? error.message : `Something went wrong (${error.name}).`);
    process.exitCode = 1;
  });
}
