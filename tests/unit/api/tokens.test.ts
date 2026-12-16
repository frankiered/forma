import { createHmac, generateKeyPairSync, randomUUID, sign, type KeyObject } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { readCookie } from '@/server/auth/cookies';
import { createTokenReader } from '@/server/auth/tokens';

const ISSUER = 'https://project.supabase.example/auth/v1';
const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const claims = () => ({ iss: ISSUER, aud: 'authenticated', role: 'authenticated', sub: randomUUID(), email: 'one@example.test', session_id: randomUUID(), exp: Math.floor(Date.now() / 1000) + 3600 });
const pair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = (key: KeyObject, kid: string) => ({ ...key.export({ format: 'jwk' }), kid, alg: 'ES256' });
const signed = (kid: string, key: KeyObject) => {
  const text = `${part({ alg: 'ES256', kid })}.${part(claims())}`;
  return `${text}.${sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
};
const shared = (secret: string) => {
  const text = `${part({ alg: 'HS256' })}.${part(claims())}`;
  return `${text}.${createHmac('sha256', secret).update(text).digest('base64url')}`;
};

describe('signing keys', () => {
  test('are fetched once, and again when a new one appears', async () => {
    const [a, b] = [pair(), pair()];
    let [keys, loads, now] = [[jwk(a.publicKey, 'a')], 0, Date.now()];
    const reader = createTokenReader({ issuer: ISSUER, now: () => now, loadKeys: async () => { loads++; return { keys }; } });
    await Promise.all([1, 2, 3].map(() => reader.read(signed('a', a.privateKey))));
    expect(loads).toBe(1);
    keys = [jwk(a.publicKey, 'a'), jwk(b.publicKey, 'b')];
    now += 31_000;
    expect(await reader.read(signed('b', b.privateKey))).not.toBeNull();
    expect(loads).toBe(2);
    // Made-up key names do not make the server ask again and again.
    for (let i = 0; i < 5; i++) expect(await reader.read(signed(`x${i}`, b.privateKey))).toBeNull();
    expect(loads).toBe(2);
  });
  test('already known keep working while they cannot be fetched', async () => {
    const a = pair();
    let [down, now] = [false, Date.now()];
    const reader = createTokenReader({ issuer: ISSUER, now: () => now, loadKeys: async () => { if (down) throw new Error('down'); return { keys: [jwk(a.publicKey, 'a')] }; } });
    expect(await reader.read(signed('a', a.privateKey))).not.toBeNull();
    down = true;
    now += 11 * 60_000;
    expect(await reader.read(signed('a', a.privateKey))).not.toBeNull();
  });
  test('that never arrived are an outage, not a sign-out', async () => {
    const reader = createTokenReader({ issuer: ISSUER, loadKeys: async () => { throw new Error('down'); } });
    await expect(reader.read(signed('a', pair().privateKey))).rejects.toThrow();
  });
});

test('a shared secret counts only when one is configured, and only the right one', async () => {
  const secret = randomUUID();
  const options = { issuer: ISSUER, loadKeys: async () => ({ keys: [] }) };
  expect(await createTokenReader({ ...options, sharedSecret: secret }).read(shared(secret))).not.toBeNull();
  expect(await createTokenReader({ ...options, sharedSecret: secret }).read(shared('another'))).toBeNull();
  expect(await createTokenReader(options).read(shared(secret))).toBeNull();
});

test('a cookie is found by its whole name', () => {
  const header = 'x__Host-access=no; __Host-accessory=no; __Host-access=a=b; theme=dark';
  expect(readCookie(header, '__Host-access')).toBe('a=b');
  expect(readCookie('__Host-access=', '__Host-access')).toBeNull();
  expect(readCookie(null, '__Host-access')).toBeNull();
});
