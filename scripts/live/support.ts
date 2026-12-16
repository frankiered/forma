/** What the live checks share: invented accounts on the real project, devices that sign in, and a way to see that nothing is left. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { createClient, ApiError, type CallOptions, type Params } from '../../src/contract/client';
import type { EndpointName, Input, Output } from '../../src/contract/v1';
import { connection } from '../../src/server/db/pool';

export const [path, origin, ...rest] = process.argv.slice(2);
if (!path || !origin) throw new Error('Name the secrets file and the site address.');
const s = JSON.parse(readFileSync(path, 'utf8')) as { url: string; ref: string; dbPassword: string; poolerHost: string; ca: string; keys: { service_role: string } };
/** A page the online service has read before, so a failure is about Forma and not about a link. */
export const knownPage = (store = 'everlane'): string => (JSON.parse(readFileSync('src/retailers/cloud-reads.json', 'utf8')) as { store: string; url: string; code: string }[]).find((r) => r.store === store && r.code === 'ok')!.url;

let failed = 0;
export const check = (what: string, ok: boolean, detail: unknown = ''): void => {
  if (!ok) failed++;
  const more = typeof detail === 'string' ? detail : JSON.stringify(detail);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok || !more ? '' : `  (${more.slice(0, 900)})`}`);
};
const admin = async (method: string, where: string, body?: object) => {
  const r = await fetch(`${s.url}/auth/v1/admin${where}`, { method, headers: { apikey: s.keys.service_role, authorization: `Bearer ${s.keys.service_role}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`The admin service answered ${r.status} to ${method} ${where.split('/')[1]}`);
  return (await r.json().catch(() => ({}))) as { id?: string; email_otp?: string };
};

const owner = new pg.Client(connection(`postgresql://postgres.${s.ref}:${encodeURIComponent(s.dbPassword)}@${s.poolerHost}:5432/postgres`, readFileSync(s.ca, 'utf8')));
/** What the database still holds of one invented account. */
export async function leftovers(id: string): Promise<{ rows: number; files: number; users: number }> {
  const count = async (sql: string): Promise<number> => (await owner.query<{ n: number }>(sql, [id])).rows[0]!.n;
  const { rows: tables } = await owner.query<{ name: string }>("select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind = 'r'");
  let rows = 0;
  for (const t of tables) rows += await count(`select count(*)::int as n from app.${t.name} where owner_id = $1`);
  return { rows, files: await count("select count(*)::int as n from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = $1::text"), users: await count('select count(*)::int as n from auth.users where id = $1') };
}

/** One device: a browser that keeps cookies, or an app that keeps tokens. */
export class Device {
  private cookies = new Map<string, string>();
  token: string | null = null;
  constructor(readonly client: 'web' | 'native', private from = new URL(origin!).origin) {}
  /** The same cookies, sent by a page of another website. */
  elsewhere(): Device {
    const d = new Device('web', 'https://elsewhere.example');
    d.cookies = new Map(this.cookies);
    return d;
  }
  private request: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (this.client === 'web') {
      if (this.cookies.size) headers.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
      headers.set('origin', this.from);
    } else if (this.token) headers.set('authorization', `Bearer ${this.token}`);
    const r = await fetch(input, { ...init, headers });
    for (const c of r.headers.getSetCookie()) {
      const [pair] = c.split(';') as [string];
      const at = pair.indexOf('=');
      if (/max-age=0(;|$)/i.test(c)) this.cookies.delete(pair.slice(0, at));
      else this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
      if (!/HttpOnly/i.test(c) || !/Secure/i.test(c) || !/SameSite=(Lax|Strict)/i.test(c)) check('every cookie is closed to scripts and other sites', false, c.replace(/=[^;]*/, '=…'));
    }
    return r;
  };
  private typed = createClient(`${origin}/api/v1`, (...a) => this.request(...a));
  call = <N extends EndpointName>(name: N, input: Input<N>, id?: string, options?: CallOptions): Promise<Output<N>> => this.typed(name, input, { id } as Params<N>, options);
  raw = (where: string, init?: RequestInit) => this.request(`${origin}/api/v1${where}`, init);
  hasCookies = () => this.cookies.size;
}
/** How a call was refused, or the answer when it was not. A call that does not exist also answers 404, so the code is part of it. */
export const refusal = (work: Promise<unknown>): Promise<string | { answered: unknown }> => work.then((answered) => ({ answered }), (e: unknown) => (e instanceof ApiError ? `${e.status} ${e.code}` : Promise.reject(e)));

export const made: string[] = [];
/** The sign-in code, from the admin service. No mail is sent. */
export const codeFor = async (email: string): Promise<string> => (await admin('POST', '/generate_link', { type: 'magiclink', email })).email_otp!;
export async function account(name: string): Promise<string> {
  const email = `forma-check-${name}-${randomUUID().slice(0, 8)}@example.com`;
  made.push((await admin('POST', '/users', { email, email_confirm: true })).id!);
  return email;
}
export async function signIn(email: string, client: 'web' | 'native'): Promise<Device> {
  const code = await codeFor(email);
  const device = new Device(client);
  const { me, tokens } = await device.call('POST /auth/verify', { email, code, client });
  if (me.email !== email) check('the right person is signed in', false);
  if (client === 'web') check('the website gets a cookie and no token', tokens === null && device.hasCookies() === 2);
  else device.token = tokens!.accessToken;
  return device;
}
/** Runs the checks, removes every invented account whatever happened, and makes sure that nothing is left of them. */
export async function withCleanUp(work: () => Promise<void>): Promise<never> {
  await owner.connect();
  try {
    await work();
  } catch (error) {
    check('the test ran to its end', false, error instanceof Error ? `${error.message} ${error.stack?.split('\n')[1]?.trim()}` : error);
  } finally {
    for (const id of made) {
      if (!(await leftovers(id)).users) continue;
      // Photos first: removing a login leaves files behind.
      const { rows } = await owner.query<{ name: string }>("select name from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = $1", [id]);
      if (rows.length) await fetch(`${s.url}/storage/v1/object/photos`, { method: 'DELETE', headers: { apikey: s.keys.service_role, authorization: `Bearer ${s.keys.service_role}`, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: rows.map((r) => r.name) }) });
      await admin('DELETE', `/users/${id}`).catch((e: Error) => check(`the invented account ${id} was removed`, false, e.message));
      const left = await leftovers(id);
      check('the test leaves nothing behind', left.rows === 0 && left.files === 0 && left.users === 0, left);
    }
    await owner.end();
  }
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
}
