import { createHmac, generateKeyPairSync, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SignedIn } from './support/supabase';
import { SUPABASE, makeToken } from './support/supabase';
import { SITE, openApp, type App } from './support/app';

let app: App;
let me: SignedIn;
const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
beforeAll(async () => { app = await openApp(); }, 60_000);
afterAll(() => app.close());
let n = 0;
beforeEach(async () => {
  me = await app.supabase.signIn(`person-${++n}@example.test`);
  app.supabase.state.down.clear();
  app.supabase.state.requests.length = 0;
  app.supabase.state.lifetime = 3600;
  warnings.mockClear();
});
/** Every test is its own network, so one test does not use up the tries of another. */
const network = () => ({ 'x-real-ip': `network-${randomUUID()}` });
const web = () => ({ ...network(), origin: SITE });
const cookieOf = (cookies: string[], name: string) => cookies.find((c) => c.startsWith(`__Host-${name}=`))!;

describe('signing in with a code', () => {
  test('on the website sets cookies that no script can read, and hands out no tokens', async () => {
    await app.ok('POST /auth/code', { email: me.email }, { headers: web() });
    const r = await app.call('POST /auth/verify', { email: me.email, code: '123456', client: 'web' }, { headers: web() });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ me: { id: me.userId, email: me.email, role: 'member', empty: true }, tokens: null });
    for (const name of ['access', 'refresh']) expect(cookieOf(r.cookies, name)).toMatch(/; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    expect(JSON.stringify(r.body)).not.toContain('eyJ');
  });
  test('in the app gives tokens and no cookies', async () => {
    await app.ok('POST /auth/code', { email: me.email }, { headers: network() });
    const r = await app.call('POST /auth/verify', { email: me.email, code: '123456', client: 'native' }, { headers: network() });
    expect(r.cookies).toEqual([]);
    const mine = { ...me, accessToken: r.body.tokens!.accessToken };
    expect(await app.ok('GET /me', {}, { as: mine })).toMatchObject({ email: me.email });
  });
  test('answers the same for an address that nobody invited, and never signs anyone up', async () => {
    const [known, unknown] = [await app.call('POST /auth/code', { email: me.email }, { headers: web() }), await app.call('POST /auth/code', { email: 'nobody@example.test' }, { headers: web() })];
    expect([unknown.status, unknown.body, [...unknown.headers.keys()].sort()]).toEqual([known.status, known.body, [...known.headers.keys()].sort()]);
    const bodies = app.supabase.state.requests.filter((r) => r.path.endsWith('/otp')).map((r) => JSON.parse(r.body) as { create_user: boolean });
    expect(bodies.map((b) => b.create_user)).toEqual([false, false]);
    expect(await app.database.admin.query("select 1 from auth.users where email = 'nobody@example.test'")).toEqual([]);
    expect(JSON.stringify(warnings.mock.calls)).not.toContain('nobody@');
  });
  test('refuses a wrong code in plain words', async () => {
    const r = await app.call('POST /auth/verify', { email: me.email, code: '000000', client: 'web' }, { headers: web() });
    expect([r.status, r.error.code, r.cookies]).toEqual([400, 'invalid', []]);
  });
  test('stops after too many emails and too many guesses, whoever asks', async () => {
    const send = (email: string, headers = web()) => app.call('POST /auth/code', { email }, { headers });
    for (let i = 0; i < 3; i++) expect((await send(me.email)).status).toBe(200);
    const fourth = await send(me.email.toUpperCase());
    expect([fourth.status, fourth.error.code]).toEqual([429, 'rate_limited']);
    expect(Number(fourth.headers.get('retry-after'))).toBeGreaterThan(0);
    const guess = () => app.call('POST /auth/verify', { email: me.email, code: '000000', client: 'web' }, { headers: web() });
    for (let i = 0; i < 10; i++) expect((await guess()).status).toBe(400);
    expect((await guess()).status).toBe(429);
    const one = web();
    for (let i = 0; i < 10; i++) expect((await send(`x${i}@example.test`, one)).status).toBe(200);
    expect((await send('x11@example.test', one)).status).toBe(429);
    const kept = JSON.stringify(await app.database.admin.query('select bucket from guard.attempts'));
    expect(kept).not.toContain('@');
    expect(kept).not.toContain('network');
  });
  test('cannot be started by another website', async () => {
    for (const origin of ['https://evil.example', 'null', '']) {
      const r = await app.call('POST /auth/verify', { email: me.email, code: '123456', client: 'web' }, { headers: { ...network(), origin } });
      expect([r.status, r.error.code, r.cookies], origin).toEqual([403, 'forbidden', []]);
    }
  });
});

describe('a token', () => {
  const now = () => Math.floor(Date.now() / 1000);
  const claims = (over = {}) => ({ iss: `${SUPABASE}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub: me.userId, email: me.email, session_id: me.sessionId, iat: now(), exp: now() + 600, ...over });
  const tryWith = async (accessToken: string) => (await app.call('GET /me', {}, { as: { ...me, accessToken } })).status;
  test('that is right works', async () => expect(await tryWith(makeToken(claims()))).toBe(200));
  test('is refused when anything about it is wrong', async () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
    const [h, p, s] = makeToken(claims()).split('.') as [string, string, string];
    const none = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url');
    const shared = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
    const wrong: Record<string, string> = {
      'signed by someone else': makeToken(claims(), { key: other }), 'an unknown key': makeToken(claims(), { kid: 'key-9' }), 'no signature': `${none}.${p}.`, 'a removed signature': `${h}.${p}.`,
      'a changed person': `${h}.${Buffer.from(JSON.stringify(claims({ sub: randomUUID() }))).toString('base64url')}.${s}`,
      'a shared secret that nobody set': `${shared}.${p}.${createHmac('sha256', '').update(`${shared}.${p}`).digest('base64url')}`,
      'run out': makeToken(claims({ exp: now() - 60 })), 'not valid yet': makeToken(claims({ nbf: now() + 600 })), 'another project': makeToken(claims({ iss: 'https://other.supabase.example/auth/v1' })),
      'another audience': makeToken(claims({ aud: 'anon' })), 'the service role': makeToken(claims({ role: 'service_role' })), 'an anonymous person': makeToken(claims({ is_anonymous: true })), 'no session': makeToken(claims({ session_id: undefined })), rubbish: 'a.b.c',
    };
    for (const [why, token] of Object.entries(wrong)) expect(await tryWith(token), why).toBe(401);
  });
  test('of a session that does not exist, or belongs to someone else, is refused', async () => {
    const other = await app.supabase.signIn('someone-else@example.test');
    expect(await tryWith(makeToken(claims({ session_id: randomUUID() })))).toBe(401);
    expect(await tryWith(makeToken(claims({ session_id: other.sessionId })))).toBe(401);
  });
  test('cannot name its own role where a person may write', async () => {
    expect((await app.ok('GET /me', {}, { as: me })).role).toBe('member');
    app.supabase.state.roles.set(me.userId, 'owner');
    const again = await app.supabase.signIn(me.email);
    expect((await app.ok('GET /me', {}, { as: again })).role).toBe('owner');
  });
});

describe('signing out', () => {
  test('counts at once, also for a token that has time left', async () => {
    expect((await app.call('GET /me', {}, { as: me })).status).toBe(200);
    const other = await app.supabase.signIn(me.email);
    const r = await app.call('POST /auth/signout', {}, { as: me, by: 'cookie' });
    expect(r.status).toBe(200);
    expect(cookieOf(r.cookies, 'refresh')).toMatch(/^__Host-refresh=; Max-Age=0/);
    expect((await app.call('GET /me', {}, { as: me })).error.code).toBe('signed_out');
    expect((await app.call('GET /me', {}, { as: me, by: 'cookie' })).status).toBe(401);
    expect((await app.call('GET /me', {}, { as: other })).status).toBe(200);
  });
  test('everywhere ends every session', async () => {
    const other = await app.supabase.signIn(me.email);
    await app.ok('POST /auth/signout', { everywhere: true }, { as: me });
    expect((await app.call('GET /me', {}, { as: other })).status).toBe(401);
  });
  test('says so when the sign-in service could not be told', async () => {
    app.supabase.state.down.add('/auth/v1/logout');
    const r = await app.call('POST /auth/signout', {}, { as: me, by: 'cookie' });
    expect([r.status, r.cookies.length]).toEqual([503, 2]);
  });
});

describe('renewing a session', () => {
  const old = async () => {
    const accessToken = app.supabase.jwt(me.userId, me.email, me.sessionId, -30);
    return { ...me, accessToken };
  };
  test('happens on the way, once for all requests that arrive together', async () => {
    const as = await old();
    app.supabase.state.refreshes = 0;
    const all = await Promise.all(Array.from({ length: 6 }, () => app.call('GET /preferences', {}, { as, by: 'cookie' })));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(app.supabase.state.refreshes).toBe(1);
    expect(new Set(all.map((r) => cookieOf(r.cookies, 'refresh'))).size).toBe(1);
    // A request that was already on its way with the old cookie still works.
    expect((await app.call('GET /preferences', {}, { as, by: 'cookie' })).status).toBe(200);
  });
  test('keeps the cookies when the sign-in service has a bad moment', async () => {
    const as = await old();
    app.supabase.state.down.add('/auth/v1/token');
    const r = await app.call('GET /me', {}, { as, by: 'cookie' });
    expect([r.status, r.error.code, r.cookies]).toEqual([503, 'unavailable', []]);
    // With a few minutes left nobody notices.
    const nearly = { ...me, accessToken: app.supabase.jwt(me.userId, me.email, me.sessionId, 120) };
    expect((await app.call('GET /me', {}, { as: nearly, by: 'cookie' })).status).toBe(200);
  });
  test('takes the cookies away when the session is over', async () => {
    const as = await old();
    await app.database.admin.query('delete from auth.sessions where id = $1', [me.sessionId]);
    const r = await app.call('GET /me', {}, { as, by: 'cookie' });
    expect(r.status).toBe(401);
    expect(r.cookies.every((c) => c.includes('Max-Age=0'))).toBe(true);
  });
  test('in the app gives new tokens, and refuses made-up ones', async () => {
    const next = await app.ok('POST /auth/refresh', { refreshToken: me.refreshToken }, { headers: network() });
    expect(next.refreshToken).not.toBe(me.refreshToken);
    expect((await app.call('GET /me', {}, { as: { ...me, accessToken: next.accessToken } })).status).toBe(200);
    expect((await app.call('POST /auth/refresh', { refreshToken: 'made-up' }, { headers: network() })).status).toBe(401);
  });
});

describe('a request from another website', () => {
  test('cannot change anything with your cookies', async () => {
    const send = (headers: Record<string, string>) => app.call('POST /garments', { name: 'Planted', category: 'tshirt' }, { as: me, by: 'cookie', headers });
    for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }, { origin: 'https://forma.example.test.evil.example' }, { origin: 'http://forma.example.test' }, { origin: '' }, { origin: '', 'sec-fetch-site': 'cross-site' }, { origin: 'null', 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' }] as Record<string, string>[]) {
      const r = await send(headers);
      expect([r.status, r.error?.code], JSON.stringify(headers)).toEqual([403, 'forbidden']);
    }
    expect((await app.ok('GET /garments', {}, { as: me })).items).toEqual([]);
    for (const origin of ['', 'null', SITE]) expect((await send({ origin, 'sec-fetch-site': 'same-origin' })).status, origin).toBe(200);
  });
  test('cannot send a form in place of JSON', async () => {
    const r = await app.call('POST /garments', { name: 'Planted', category: 'tshirt' }, { as: me, by: 'cookie', headers: { 'content-type': 'text/plain' } });
    expect(r.status).toBe(400);
  });
});

test('a pass for live updates belongs to the person who asks', async () => {
  expect(await app.ok('GET /realtime', {}, { as: me })).toMatchObject({ url: SUPABASE, topic: `owner:${me.userId}`, token: me.accessToken });
});
test('nothing that was logged holds a token, an address or a code', () => {
  const logged = JSON.stringify([...errors.mock.calls, ...warnings.mock.calls]);
  expect(logged).not.toMatch(/eyJ|@example\.test|123456/);
});
