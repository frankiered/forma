import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { after } from 'next/server';
import { z } from 'zod';
import { ENDPOINTS, type EndpointName, type Output } from '@/contract/v1';
import { explain } from '@/domain/schemas';
import { noCookies } from '@/server/auth/cookies';
import { SessionOver, type Caller } from '@/server/auth/session';
import { withOwner, type Db } from '@/server/db/db';
import { deps, type Deps } from '@/server/services/deps';
import { Problem, STATUS, signedOut } from '@/server/services/problem';
import type { StoredPhotos } from '@/server/services/storage';
import { readBody } from './body';

type Parsed<N extends EndpointName> = z.output<(typeof ENDPOINTS)[N]['input']>;
interface Base<N extends EndpointName> {
  deps: Deps; request: Request; input: Parsed<N>;
  /** The picture, for the one call that takes a form. */
  file: Uint8Array | null;
  setCookies(cookies: string[]): void;
  /** Runs once the answer has been sent and the change is final. */
  later(work: () => Promise<void>): void;
}
export interface Call<N extends EndpointName> extends Base<N> { db: Db; id: string; caller: Caller; photos: StoredPhotos }
type Context = { params: Promise<Record<string, string>> };
type Handler = (request: Request, context: Context) => Promise<Response>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** The only id that is not a record. */
const NAMED_IDS: EndpointName[] = ['POST /fit/suggestions/:id'];

/**
 * A call for someone who is signed in. `work` runs in one transaction as that person. `finish` runs after it, for what should not
 * hold a database connection, such as asking for the address of a photo.
 */
export function route<N extends EndpointName>(name: N, work: (call: Call<N>) => Promise<Output<N>>): Handler;
export function route<N extends EndpointName, T>(name: N, work: (call: Call<N>) => Promise<T>, finish: (value: T, call: Omit<Call<N>, 'db'>) => Promise<Output<N> | Response>): Handler;
export function route<N extends EndpointName, T>(name: N, work: (call: Call<N>) => Promise<T>, finish?: (value: T, call: Omit<Call<N>, 'db'>) => Promise<Output<N> | Response>): Handler {
  return (request, context) => answer(name, request, async (base) => {
    const { deps: d } = base;
    const caller = await d.sessions.caller(request.headers);
    base.setCookies(caller.cookies);
    if (caller.by === 'cookie' && request.method !== 'GET') checkOrigin(request, d.env.FORMA_SITE_URL);
    const id = (await context.params)?.id ?? '';
    if (name.includes(':id') && !NAMED_IDS.includes(name) && !UUID.test(id)) throw new Problem('not_found', 'That does not exist.');
    const { input, file, hash } = await readInput(name, request);
    const call = { ...base, input, file, id, caller, photos: d.photos(caller.claims, caller.token) };
    const value = await withOwner(d.database, caller.claims, (db) => once(db, name, request, `${id} ${hash}`, () => work({ ...call, db })));
    return finish ? finish(value, call) : (value as Output<N>);
  });
}
/** A call that works without signing in. */
export function open<N extends EndpointName>(name: N, work: (call: Base<N>) => Promise<Output<N>>): Handler {
  return (request) => answer(name, request, async (base) => {
    // An app sends no origin. A website always does, so another website cannot sign someone in here.
    if (request.method !== 'GET' && request.headers.has('origin')) checkOrigin(request, base.deps.env.FORMA_SITE_URL);
    return work({ ...base, ...(await readInput(name, request)) });
  });
}

async function answer<N extends EndpointName>(name: N, request: Request, run: (base: Omit<Base<N>, 'input' | 'file'>) => Promise<Output<N> | Response>): Promise<Response> {
  const headers = new Headers({ 'cache-control': 'no-store', 'content-type': 'application/json', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow' });
  const tasks: (() => Promise<void>)[] = [];
  const setCookies = (cookies: string[]) => cookies.forEach((c) => headers.append('set-cookie', c));
  try {
    const d = deps();
    const value = await run({ deps: d, request, setCookies, later: (work) => void tasks.push(work) });
    for (const task of tasks) after(() => task().catch((error: unknown) => report(`${name} afterwards`, error)));
    if (value instanceof Response) {
      headers.forEach((v, k) => { if (k === 'set-cookie') value.headers.append(k, v); });
      return value;
    }
    if (d.checkAnswers) checkAnswer(name, value);
    return new Response(JSON.stringify(value), { headers });
  } catch (error) {
    const p = toProblem(name, error);
    if (error instanceof SessionOver) {
      headers.delete('set-cookie');
      setCookies(noCookies());
    }
    if (p.more.retryAfter) headers.set('retry-after', String(p.more.retryAfter));
    return new Response(JSON.stringify({ error: { code: p.code, message: p.message, ...p.more } }), { status: STATUS[p.code], headers });
  }
}

const isLocal = (host: string | null) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? '');
/** Changes are taken from this website only. The preview address of a deployment counts as this website too. */
function checkOrigin(request: Request, site: string): void {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  // Only the browser itself can write sec-fetch-site. Some leave the origin out, or send "null", when a page hides where it came from.
  const from = request.headers.get('sec-fetch-site');
  const known = origin === new URL(site).origin || origin === `https://${host}` || (isLocal(host) && origin === `http://${host}`);
  const hidden = !origin || origin === 'null';
  if (from ? from !== 'same-origin' || !(known || hidden) : !known) throw new Problem('forbidden', 'That request did not come from this website.');
}

async function readInput<N extends EndpointName>(name: N, request: Request): Promise<{ input: Parsed<N>; file: Uint8Array | null; hash: string }> {
  const query = request.method === 'GET' || request.method === 'DELETE';
  const { value, file, hash } = query ? { value: Object.fromEntries(new URL(request.url).searchParams), file: null, hash: '' } : await readBody(name, request);
  const parsed = ENDPOINTS[name].input.safeParse(value);
  if (!parsed.success) throw new Problem('invalid', explain(parsed.error));
  // A schema fills in what was left out. A change may only touch what was really sent, or one new note would reset the rest.
  const input = request.method === 'PATCH' ? Object.fromEntries(Object.entries(parsed.data as object).filter(([k]) => k in (value as object))) : parsed.data;
  return { input: input as Parsed<N>, file, hash };
}

/** The same key and the same request again gets the first answer. The key is taken before any work, so two at once cannot both run. */
async function once<T>(db: Db, endpoint: string, request: Request, what: string, work: () => Promise<T>): Promise<T> {
  const key = request.method === 'POST' ? request.headers.get('idempotency-key') : null;
  if (!key) return work();
  if (!UUID.test(key)) throw new Problem('invalid', 'The Idempotency-Key must be a UUID.');
  const hash = createHash('sha256').update(what).digest('hex');
  const taken = await db.query('insert into idempotency_keys (key, endpoint, body_hash) values ($1, $2, $3) on conflict do nothing returning 1 as ok', [key, endpoint, hash]);
  if (!taken.length) {
    const [first] = await db.query<{ endpoint: string; body_hash: string; reply: { value: T } }>('select endpoint, body_hash, reply from idempotency_keys where key = $1', [key]);
    if (!first || first.endpoint !== endpoint || first.body_hash !== hash) throw new Problem('invalid', 'That Idempotency-Key was already used for another request.');
    return first.reply.value;
  }
  const value = await work();
  await db.query('update idempotency_keys set reply = $2::jsonb where key = $1', [key, JSON.stringify({ value })]);
  return value;
}

function toProblem(name: string, error: unknown): Problem {
  if (error instanceof Problem) return error;
  const code = String((error as { code?: unknown } | null)?.code ?? '');
  if (code === 'FD001') return new Problem('not_found', 'That was deleted.');
  if (code === '28000' || code === '42501') {
    report(name, error);
    return signedOut();
  }
  if (/^22|^235(02|03|14)$/.test(code)) return new Problem('invalid', 'Something in that request cannot be stored.');
  if (/^(40001|40P01|23505)$/.test(code)) return new Problem('conflict', 'Something else changed at the same moment. Try again.');
  report(name, error);
  if (/^(57|08|53)|^E[A-Z]+$/.test(code) || /timeout|terminated/i.test(String((error as Error | null)?.message))) return new Problem('unavailable', 'Forma cannot reach its records right now. Try again in a minute.', { retryAfter: 60 });
  return new Problem('failed', 'Something went wrong on our side. Try again.');
}
/** Where it happened and what kind of thing it was. Never the message, because that can repeat what someone typed. */
function report(name: string, error: unknown): void {
  const e = error as { name?: string; code?: string; stack?: string } | null;
  console.error(`${name}: ${e?.name ?? 'Error'} ${e?.code ?? ''}`, e?.stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 6).join('\n'));
}

function checkAnswer(name: EndpointName, value: unknown): void {
  const sent: unknown = JSON.parse(JSON.stringify(value));
  const r = ENDPOINTS[name].output.safeParse(sent);
  if (!r.success) throw new Error(`${name} does not match the contract. ${explain(r.error)}`);
  if (!isDeepStrictEqual(JSON.parse(JSON.stringify(r.data)), sent)) throw new Error(`${name} sends something that is not in the contract.`);
}
