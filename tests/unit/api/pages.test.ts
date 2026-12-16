import { NextRequest } from 'next/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { config, middleware } from '@/middleware';

const SITE = 'https://forma.example.test';
const open = (path: string, cookie = '') => middleware(new NextRequest(`${SITE}${path}`, { headers: cookie ? { cookie } : {} }));
const signedIn = '__Host-refresh=abc';
const policyOf = (r: Response) => Object.fromEntries(r.headers.get('content-security-policy')!.split('; ').map((part) => [part.split(' ')[0]!, part.split(' ').slice(1)]));
afterEach(() => vi.unstubAllEnvs());

describe('someone without a session', () => {
  test('is sent to sign in, and comes back to the page afterwards', () => {
    const to = (path: string) => open(path).headers.get('location');
    expect(to('/saved')).toBe(`${SITE}/sign-in?next=%2Fsaved`);
    expect(to('/share?url=https%3A%2F%2Fshop.example%2Ftee')).toBe(`${SITE}/sign-in?next=${encodeURIComponent('/share?url=https%3A%2F%2Fshop.example%2Ftee')}`);
    expect(to('/')).toBe(`${SITE}/sign-in`);
    expect(open('/saved', 'other=1').status).toBe(307);
  });
  test('can still open the sign-in page and the offline page', () => {
    for (const path of ['/sign-in', '/sign-in?next=%2Fsaved', '/offline']) expect(open(path).headers.get('location'), path).toBeNull();
  });
});
test('someone with a session gets the page', () => {
  expect(open('/saved', signedIn).headers.get('location')).toBeNull();
  expect(open('/saved', '__Host-access=abc').headers.get('location')).toBeNull();
});

describe('every page', () => {
  test('may run only its own scripts, with a new nonce each time', () => {
    const [a, b] = [policyOf(open('/saved', signedIn)), policyOf(open('/saved', signedIn))];
    expect(a['script-src']).toEqual(["'self'", expect.stringMatching(/^'nonce-[\w+/=]{22,}'$/), "'strict-dynamic'"]);
    expect(a['script-src']![1]).not.toBe(b['script-src']![1]);
    expect(JSON.stringify(a)).not.toMatch(/unsafe/);
  });
  test('tells Next which nonce to put on its scripts', () => {
    const r = open('/saved', signedIn);
    expect(r.headers.get('x-middleware-request-content-security-policy')).toBe(r.headers.get('content-security-policy'));
  });
  test('loads pictures from shops, and talks to nobody but itself and Supabase', () => {
    vi.stubEnv('SUPABASE_URL', 'https://project.supabase.example/');
    const p = policyOf(open('/saved', signedIn));
    expect(p['connect-src']).toEqual(["'self'", 'https://project.supabase.example', 'wss://project.supabase.example']);
    expect(p['img-src']).toEqual(["'self'", 'https:', 'data:', 'blob:']);
    expect([p['default-src'], p['frame-ancestors'], p['object-src'], p['base-uri'], p['form-action']]).toEqual([["'self'"], ["'none'"], ["'none'"], ["'none'"], ["'self'"]]);
  });
  test('cannot be framed, indexed, guessed at, or followed by where it came from', () => {
    for (const r of [open('/saved', signedIn), open('/sign-in'), open('/saved')]) {
      expect(Object.fromEntries(['x-frame-options', 'x-content-type-options', 'referrer-policy', 'x-robots-tag'].map((h) => [h, r.headers.get(h)]))).toEqual({
        'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow',
      });
      expect(r.headers.get('strict-transport-security')).toMatch(/^max-age=\d{8}/);
    }
  });
  test('stands alone, except the one that a shop page hands itself to', () => {
    expect(open('/saved', signedIn).headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(open('/import', signedIn).headers.get('cross-origin-opener-policy')).toBe('unsafe-none');
  });
});

test('the API, files and the service worker are left alone', () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);
  for (const path of ['/api/v1/me', '/_next/static/x.js', '/manifest.webmanifest', '/sw.js', '/icons/f.svg', '/cover.webp', '/favicon.ico', '/robots.txt']) expect(matcher.test(path), path).toBe(false);
  for (const path of ['/', '/saved', '/products/123', '/sign-in', '/import', '/apiary', '/icons-of-style']) expect(matcher.test(path), path).toBe(true);
});
