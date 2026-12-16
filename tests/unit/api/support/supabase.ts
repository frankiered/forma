import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import type { TestDatabase } from '../../services/support/database';

export const SUPABASE = 'https://project.supabase.example';
// Joined here, so that the check for leaked keys does not take an invented one for a real one.
const invented = (kind: string) => ['sb', kind, 'for', 'tests', 'only'].join('_');
export const PUBLISHABLE = invented('publishable');
export const SECRET = invented('secret');
export const RETRIEVE_SECRET = 'a-shared-secret-for-tests-that-is-long';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const KID = 'key-1';
const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
export function makeToken(claims: object, o: { alg?: string; kid?: string; key?: typeof privateKey } = {}): string {
  const text = `${part({ alg: o.alg ?? 'ES256', typ: 'JWT', kid: o.kid ?? KID })}.${part(claims)}`;
  return `${text}.${sign('sha256', Buffer.from(text), { key: o.key ?? privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}
const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export interface SignedIn { userId: string; email: string; sessionId: string; accessToken: string; refreshToken: string }

/**
 * A stand-in for the parts of Supabase that the API calls: Auth, Storage and the edge function. It answers in the same shapes, keeps its sessions in
 * the same tables as the real one, and lets the storage rules of the real migrations decide. It is not the real service.
 */
export function fakeSupabase(database: TestDatabase) {
  const refreshTokens = new Map<string, { sessionId: string; next?: string; used: boolean }>();
  const codes = new Map<string, string>();
  const state = {
    files: new Map<string, Uint8Array>(), asked: [] as string[], emails: [] as string[], requests: [] as { method: string; path: string; headers: Headers; body: string }[], refreshes: 0,
    /** Paths that answer with a failure, such as '/auth/v1/admin'. */
    down: new Set<string>(), lifetime: 3600, roles: new Map<string, string>(),
  };
  const jwt = (userId: string, email: string, sessionId: string, seconds = state.lifetime) => {
    const now = Math.floor(Date.now() / 1000);
    return makeToken({ iss: `${SUPABASE}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub: userId, email, session_id: sessionId, is_anonymous: false, iat: now, exp: now + seconds, app_metadata: { provider: 'email', role: state.roles.get(userId) }, user_metadata: { role: 'owner' } });
  };
  async function session(sessionId: string): Promise<{ user_id: string; email: string } | undefined> {
    return (await database.admin.query<{ user_id: string; email: string }>('select s.user_id, u.email from auth.sessions s join auth.users u on u.id = s.user_id where s.id = $1', [sessionId]))[0];
  }
  async function issue(sessionId: string) {
    const s = (await session(sessionId))!;
    const refresh = randomUUID();
    refreshTokens.set(refresh, { sessionId, used: false });
    return { access_token: jwt(s.user_id, s.email, sessionId), refresh_token: refresh, token_type: 'bearer', expires_in: state.lifetime, expires_at: Math.floor(Date.now() / 1000) + state.lifetime, user: { id: s.user_id } };
  }
  async function signIn(email: string): Promise<SignedIn> {
    const [user] = await database.admin.query<{ id: string }>('insert into auth.users (email) values ($1) on conflict (email) do update set email = excluded.email returning id', [email]);
    const [s] = await database.admin.query<{ id: string }>('insert into auth.sessions (user_id) values ($1) returning id', [user!.id]);
    const t = await issue(s!.id);
    return { userId: user!.id, email, sessionId: s!.id, accessToken: t.access_token, refreshToken: t.refresh_token };
  }
  const claimsOf = (headers: Headers) => JSON.parse(Buffer.from((headers.get('authorization') ?? '').split('.')[1] ?? '', 'base64url').toString() || '{}') as { sub: string; session_id: string; role: string };

  async function auth(path: string, method: string, headers: Headers, body: Record<string, string>): Promise<Response> {
    if (path === '/.well-known/jwks.json') return say(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: KID, alg: 'ES256', use: 'sig' }] });
    if (path === '/otp') {
      state.emails.push(body.email!);
      const known = await database.admin.query('select 1 from auth.users where email = $1', [body.email]);
      if (!known.length) return say(422, { code: 422, error_code: 'otp_disabled', msg: 'Signups not allowed for otp' });
      codes.set(body.email!, '123456');
      return say(200, {});
    }
    if (path === '/verify') {
      if (codes.get(body.email!) !== body.token) return say(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
      codes.delete(body.email!);
      const { sessionId } = await signIn(body.email!);
      return say(200, await issue(sessionId));
    }
    if (path.startsWith('/token')) {
      state.refreshes++;
      const known = refreshTokens.get(body.refresh_token!);
      if (!known || !(await session(known.sessionId))) return say(400, { code: 400, error_code: 'refresh_token_not_found' });
      // The parent of the newest token still answers with the newest one.
      if (known.next && !refreshTokens.get(known.next)!.used) return say(200, { ...(await issue(known.sessionId)), refresh_token: known.next });
      if (known.used) return say(400, { code: 400, error_code: 'refresh_token_already_used' });
      const next = await issue(known.sessionId);
      Object.assign(known, { used: true, next: next.refresh_token });
      return say(200, next);
    }
    if (path.startsWith('/logout')) {
      const c = claimsOf(headers);
      if (!(await session(c.session_id))) return say(403, { code: 403, error_code: 'session_not_found' });
      await database.admin.query(path.endsWith('global') ? 'delete from auth.sessions where user_id = $1' : 'delete from auth.sessions where id = $1', [path.endsWith('global') ? c.sub : c.session_id]);
      return new Response(null, { status: 204 });
    }
    if (path.startsWith('/admin/users/') && method === 'DELETE') {
      if (headers.get('apikey') !== SECRET) return say(401, { code: 401, error_code: 'no_authorization' });
      const gone = await database.admin.query('delete from auth.users where id = $1 returning 1 as ok', [path.slice('/admin/users/'.length)]);
      return gone.length ? say(200, {}) : say(404, { code: 404, error_code: 'user_not_found' });
    }
    return say(404, {});
  }

  /** Each file is also a row in storage.objects, written and read as the caller, so the real rules decide. */
  async function storage(path: string, method: string, headers: Headers, body: Uint8Array): Promise<Response> {
    const as = <T extends object>(text: string, params: unknown[]) => database.as('authenticated', claimsOf(headers), (db) => db.query<T>(text, params)).catch(() => null);
    const json = () => JSON.parse(Buffer.from(body).toString()) as { paths: string[]; prefixes: string[]; prefix: string; expiresIn: number; limit: number };
    const visible = async (names: string[]) => new Set((await as<{ name: string }>("select name from storage.objects where bucket_id = 'photos' and name = any($1)", [names]))?.map((r) => r.name));
    // The real service keeps its own records. Here they share the request's transaction, so what that one undid is written down again.
    const mine = `${claimsOf(headers).sub}/`;
    const kept = [...state.files.keys()].filter((f) => f.startsWith(mine));
    if (kept.length) await as("insert into storage.objects (bucket_id, name) select 'photos', x from unnest($1::text[]) x where not exists (select 1 from storage.objects o where o.bucket_id = 'photos' and o.name = x)", [kept]);
    if (path === '/object/sign/photos') {
      const { paths, expiresIn } = json();
      const seen = await visible(paths);
      return say(200, paths.map((p) => (seen.has(p) ? { path: p, error: null, signedURL: `/object/sign/photos/${p}?token=${expiresIn}` } : { path: p, error: 'Either the object does not exist or you do not have access to it', signedURL: null })));
    }
    if (path === '/object/list/photos') {
      const { prefix, limit } = json();
      const found = (await as<{ name: string }>("select name from storage.objects where name like $1 || '/%' order by name limit $2", [prefix, limit])) ?? [];
      return say(200, found.map((r) => ({ name: r.name.slice(prefix.length + 1) })));
    }
    if (path === '/object/photos' && method === 'DELETE') {
      const gone = (await as<{ name: string }>("delete from storage.objects where bucket_id = 'photos' and name = any($1) returning name", [json().prefixes])) ?? [];
      gone.forEach((r) => state.files.delete(r.name));
      return say(200, gone);
    }
    if (path.startsWith('/object/authenticated/photos/')) {
      const name = path.slice('/object/authenticated/photos/'.length);
      return (await visible([name])).has(name) ? new Response(Buffer.from(state.files.get(name)!)) : say(400, { statusCode: '404', error: 'not_found' });
    }
    if (path.startsWith('/object/photos/') && method === 'POST') {
      const name = path.slice('/object/photos/'.length);
      if (state.files.has(name)) return say(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      if (!(await as("insert into storage.objects (bucket_id, name) values ('photos', $1) returning 1 as ok", [name]))) return say(400, { statusCode: '403', error: 'Unauthorized' });
      state.files.set(name, body);
      return say(200, { Key: `photos/${name}` });
    }
    return say(404, {});
  }

  const request = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const [path, method, headers] = [url.pathname + url.search, init.method ?? 'GET', new Headers(init.headers)];
    const bytes = init.body instanceof Uint8Array ? init.body : new TextEncoder().encode(String(init.body ?? ''));
    state.requests.push({ method, path: url.href, headers, body: Buffer.from(bytes).toString('utf8') });
    if (url.origin !== SUPABASE) throw new Error(`The API asked ${url.origin}, and it may only ask Supabase.`);
    if ([...state.down].some((p) => path.startsWith(p))) return say(503, { msg: 'down' });
    if (path.startsWith('/auth/v1')) return auth(path.slice('/auth/v1'.length), method, headers, bytes.length ? JSON.parse(Buffer.from(bytes).toString()) : {});
    if (path.startsWith('/storage/v1')) return storage(path.slice('/storage/v1'.length), method, headers, bytes);
    if (path === '/functions/v1/retrieve') {
      if (headers.get('x-forma-secret') !== RETRIEVE_SECRET) return say(401, {});
      state.asked.push((JSON.parse(Buffer.from(bytes).toString()) as { jobId: string }).jobId);
      return say(202, { accepted: true });
    }
    return say(404, {});
  }) as typeof fetch;
  return { state, request, signIn, jwt, hash: (b: Uint8Array) => createHash('sha256').update(b).digest('hex') };
}
export type FakeSupabase = ReturnType<typeof fakeSupabase>;
