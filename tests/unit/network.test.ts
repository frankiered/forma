import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { isPublicAddress } from '@/server/net/addresses';
import { createNet, looksLikeBotCheck, type Net } from '@/server/net/net';
import { robotsAllow } from '@/server/net/robots';
import { BOT_CHECK, genericPage } from '../fixtures/retailers';
/** Made beforehand: packing it takes long enough on a busy computer to use up the time limit under test. */
const BOMB = gzipSync(Buffer.alloc(9_000_000, 'a'));

let server: Server;
let base: string;
let net: Net;
const hits: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url ?? '/';
    hits.push(url);
    const html = (body: string, status = 200) => res.writeHead(status, { 'content-type': 'text/html' }).end(body);
    if (url === '/robots.txt') return void res.writeHead(200, { 'content-type': 'text/plain' }).end('User-agent: *\nDisallow: /private/\nAllow: /private/ok\n');
    if (url === '/ok') return void html('<p>hello</p>');
    if (url === '/gzip') return void res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end(gzipSync('<p>zipped</p>'));
    if (url === '/bomb') return void res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end(BOMB);
    if (url === '/big') return void html('x'.repeat(6_000_000));
    if (url === '/slow') return;
    if (url === '/bot') return void html(BOT_CHECK);
    if (url === '/denied') return void html('no', 403);
    if (url === '/busy') return void res.writeHead(429, { 'retry-after': '60', 'content-type': 'text/html' }).end('slow down');
    if (url === '/gone') return void html('none', 404);
    if (url === '/zip') return void res.writeHead(200, { 'content-type': 'application/zip' }).end('PK');
    if (url === '/hop') return void res.writeHead(302, { location: '/ok' }).end();
    if (url === '/loop') return void res.writeHead(302, { location: '/loop' }).end();
    if (url === '/inside') return void res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data' }).end();
    if (url === '/filelink') return void res.writeHead(302, { location: 'file:///etc/passwd' }).end();
    html('?');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
  net = createNet({ allowHosts: [`127.0.0.1:${port}`], gapMs: 0, timeoutMs: 600 });
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code);

describe('addresses', () => {
  test.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', 'not-an-ip'])('%s is not public', (ip) =>
    expect(isPublicAddress(ip)).toBe(false));
  test.each(['1.1.1.1', '151.101.1.1', '2606:4700::1111'])('%s is public', (ip) => expect(isPublicAddress(ip)).toBe(true));
});

describe('unsafe addresses are refused before any request', () => {
  const strict = createNet({ gapMs: 0, timeoutMs: 600 });
  test.each([
    'http://localhost/x', 'https://127.0.0.1/', 'https://[::1]/', 'https://10.0.0.5/a', 'https://printer.local/', 'https://router.internal/', 'https://intranet/',
    'ftp://example.com/', 'file:///c:/x', 'javascript:alert(1)', 'https://user:pass@example.com/', 'https://example.com:8443/', 'https://2130706433/', 'https://0x7f.1/', 'nonsense',
  ])('%s', async (url) => expect(await code(strict.get(url))).toBe('unsafe_url'));
  test('a public name that resolves to a private address is refused', async () => {
    const rebinding = createNet({ gapMs: 0, timeoutMs: 600, resolve: async () => ['93.184.216.34', '192.168.0.10'] });
    expect(await code(rebinding.get('https://shop.example/tee'))).toBe('unsafe_url');
  });
});

describe('fetching', () => {
  test('reads a page and reports where it ended up', async () => {
    const r = await net.get(`${base}/hop`);
    expect(r.text).toBe('<p>hello</p>');
    expect(r.url).toBe(`${base}/ok`);
  });
  test('reads compressed pages', async () => expect((await net.get(`${base}/gzip`)).text).toBe('<p>zipped</p>'));
  test.each([
    ['/big', 'too_large'], ['/bomb', 'too_large'], ['/slow', 'timeout'], ['/bot', 'blocked'], ['/denied', 'blocked'], ['/gone', 'not_found'], ['/zip', 'bad_type'],
    ['/loop', 'bad_redirect'], ['/inside', 'unsafe_url'], ['/filelink', 'unsafe_url'], ['/private/x', 'robots'],
  ])('%s gives %s', async (p, expected) => expect(await code(net.get(base + p))).toBe(expected));
  test('a page the robots file forbids is never requested', async () => {
    await code(net.get(`${base}/private/y`));
    expect(hits).not.toContain('/private/y');
    expect(hits.filter((h) => h === '/robots.txt')).toHaveLength(1);
  });
  test('after a rate limit the host is left alone', async () => {
    const own = createNet({ allowHosts: [new URL(base).host], gapMs: 0, timeoutMs: 600 });
    expect(await code(own.get(`${base}/busy`))).toBe('rate_limited');
    const before = hits.length;
    expect(await code(own.get(`${base}/ok`))).toBe('rate_limited');
    expect(hits.length).toBe(before);
  });
  test('offline mode sends nothing', async () => {
    const off = createNet({ allowHosts: [new URL(base).host], offline: true });
    const before = hits.length;
    expect(await code(off.get(`${base}/ok`))).toBe('offline');
    expect(hits.length).toBe(before);
  });
  test('an unreachable host is a network problem, not a crash', async () => {
    const dead = createNet({ allowHosts: ['127.0.0.1:1'], gapMs: 0, timeoutMs: 600, respectRobots: false });
    expect(await code(dead.get('http://127.0.0.1:1/'))).toBe('network');
  });
});

describe('robots rules', () => {
  const rules = 'User-agent: *\nAllow: /*?variant=\nDisallow: /*?\nDisallow: /cart\nDisallow: /*/size-guide$\n\nUser-agent: other\nDisallow: /';
  test.each([
    ['/products/tee', true], ['/products/tee?variant=2', true], ['/products/tee?x=1', false], ['/cart/a', false], ['/us/size-guide', false], ['/us/size-guide/more', true],
  ])('%s allowed: %s', (p, allowed) => expect(robotsAllow(rules, p)).toBe(allowed));
  test('an empty file allows everything', () => expect(robotsAllow('', '/a')).toBe(true));
});

test('a full product page is not mistaken for a bot check', () => {
  expect(looksLikeBotCheck(BOT_CHECK)).toBe(true);
  expect(looksLikeBotCheck(genericPage('<script>/* bm-verify */</script>'))).toBe(false);
});
