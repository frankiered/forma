import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { isPublicAddress as onNode } from '@/server/net/addresses';
import { isPublicAddress } from '../../../supabase/functions/retrieve/addresses';
import { createEdgeNet, pausedUntil, type EdgeOptions } from '../../../supabase/functions/retrieve/net';
import { BOT_CHECK } from '../../fixtures/retailers';

const SHOP = 'https://www.shop.com';
let server: Server;
let port: number;
let hits: string[] = [];
let agents: (string | undefined)[] = [];
let robots = 'User-agent: *\nDisallow: /private/\nAllow: /private/ok\n';

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url ?? '/';
    hits.push(url);
    agents.push(req.headers['user-agent']);
    const html = (body: string | Buffer, status = 200, headers = {}) => res.writeHead(status, { 'content-type': 'text/html', ...headers }).end(body);
    const go = (location: string) => res.writeHead(302, { location }).end();
    if (url === '/robots.txt') return void (robots === 'moved' ? go('/rules') : robots === '500' ? html('no', 500) : robots === '404' ? html('no', 404) : html(robots, 200, { 'content-type': 'application/octet-stream' }));
    if (url === '/rules') return void html('User-agent: *\nDisallow: /');
    const pages: Record<string, () => unknown> = {
      '/ok': () => html('<p>hello</p>'), '/gzip': () => html(gzipSync('<p>zipped</p>'), 200, { 'content-encoding': 'gzip' }), '/latin': () => html(Buffer.from([0xa3, 0x32, 0x30]), 200, { 'content-type': 'text/html; charset=iso-8859-1' }),
      '/odd': () => html('£20', 200, { 'content-type': 'text/html; charset=no-such-thing' }), '/bomb': () => html(gzipSync(Buffer.alloc(12_000_000, 'a')), 200, { 'content-encoding': 'gzip' }), '/big': () => html('x'.repeat(9_000_000)),
      '/slow': () => undefined, '/drip': () => { res.writeHead(200, { 'content-type': 'text/html' }); const t = setInterval(() => res.write('x'), 50); res.on('close', () => clearInterval(t)); },
      '/bot': () => html(BOT_CHECK), '/denied': () => html('no', 403), '/legal': () => html('no', 451), '/busy': () => html('slow down', 429, { 'retry-after': '120' }), '/later': () => html('x', 503, { 'retry-after': new Date(Date.now() + 300_000).toUTCString() }), '/oops': () => html('x', 502),
      '/gone': () => html('none', 404), '/zip': () => html('PK', 200, { 'content-type': 'application/zip' }), '/hop': () => go('/ok'), '/loop': () => go('/loop'), '/inside': () => go('https://192.168.0.1/x'), '/inner': () => go('https://inner.shop.com/x'),
      '/plain': () => go('http://www.shop.com/ok'), '/broken': () => go('https://[oops'), '/file': () => go('file:///etc/passwd'), '/forbidden': () => go('/private/x'), '/key': () => go('https://other.shop.com/ok'), '/cut': () => { res.writeHead(200, { 'content-type': 'text/html', 'content-length': '500' }); res.write('<p>'); setTimeout(() => res.destroy(), 30); },
    };
    (pages[url.split('?')[0]!] ?? (() => html('?', 404)))();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  hits = [];
  agents = [];
  robots = 'User-agent: *\nDisallow: /private/\nAllow: /private/ok\n';
  pausedUntil.clear();
});

/** Takes the place of Deno's fetch. Every name leads to the server above. */
const asked: string[] = [];
const local: typeof fetch = (input, init) => {
  const url = new URL(String(input));
  asked.push(url.href);
  return fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, init);
};
const names: Record<string, string[]> = { 'www.shop.com': ['93.184.216.34', '2606:4700::1111'], 'other.shop.com': ['93.184.216.34'], 'inner.shop.com': ['93.184.216.34', '10.0.0.1'], 'silent.shop.com': [] };
const net = (o: EdgeOptions = {}) => createEdgeNet({ gapMs: 0, timeoutMs: 500, request: local, resolve: async (host) => names[host] ?? [], ...o });
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code);

describe('addresses on Deno', () => {
  const refused = ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '100.127.255.255', '0.0.0.0', '224.0.0.1', '255.255.255.255', '192.0.0.1', '192.0.2.1', '192.88.99.1', '198.18.0.1', '198.19.255.255', '198.51.100.1', '203.0.113.1',
    '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '64:ff9b:1::1', '2002:7f00:1::', '2001::1', '2001:db8::1', '100::1', 'not-an-ip', ''];
  test.each(refused)('%s is not public', (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
    expect(onNode(ip)).toBe(false);
  });
  test.each(['::7f00:1', 'fec0::1', '3fff::1', '5f00::1', '::ffff:1.1.1.1', '1.2.3', '1.2.3.4.5', '01.2.3.0004', '1.2.3.256', '0x7f.0.0.1', '1::2::3', '2606:4700::g', '2606:4700:1:2:3:4:5:6:7', '2606:4700::1%eth0', ':::'])('%s is refused here too', (ip) => expect(isPublicAddress(ip)).toBe(false));
  test.each(['1.1.1.1', '151.101.1.1', '100.63.255.255', '100.128.0.1', '172.15.0.1', '172.32.0.1', '198.17.0.1', '198.20.0.1', '223.255.255.255', '2606:4700::1111', '2a00:1450:4009:0:0:0:0:200e', '2001:4860:4860::8888'])('%s is public', (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
    expect(onNode(ip)).toBe(true);
  });
});

describe('before anything is sent', () => {
  test.each([
    'http://localhost/x', 'https://127.0.0.1/', 'https://[::1]/', 'https://10.0.0.5/a', 'https://printer.local/', 'https://router.internal/', 'https://intranet/', 'ftp://example.com/', 'file:///c:/x', 'javascript:alert(1)', 'https://user:pass@example.com/', 'https://example.com:8443/', 'https://2130706433/', 'https://0x7f.1/', 'nonsense',
  ])('%s', async (url) => {
    asked.length = 0;
    expect(await code(net().get(url))).toBe('unsafe_url');
    expect(asked).toEqual([]);
  });
  test('one private answer refuses the name', async () => {
    asked.length = 0;
    expect(await code(net().get('https://inner.shop.com/x'))).toBe('unsafe_url');
    expect(asked).toEqual([]);
  });
  test('a name without an answer is a network problem', async () => {
    expect(await code(net().get('https://silent.shop.com/x'))).toBe('network');
    expect(await code(net({ resolve: async () => { throw new Error('down'); } }).get(`${SHOP}/ok`))).toBe('network');
  });
  test('the name is looked up before every request', async () => {
    const answers = [['93.184.216.34'], ['93.184.216.34'], ['127.0.0.1']];
    expect(await code(net({ resolve: async () => answers.shift()! }).get(`${SHOP}/hop`))).toBe('unsafe_url');
    expect(hits).toEqual(['/robots.txt', '/hop']);
  });
});

describe('reading', () => {
  test('follows a redirect, says where it ended, and says who is asking', async () => {
    const r = await net().get(`${SHOP}/hop`);
    expect([r.url, r.text, r.status]).toEqual([`${SHOP}/ok`, '<p>hello</p>', 200]);
    expect(new TextDecoder().decode(r.bytes)).toBe('<p>hello</p>');
    expect(agents.every((a) => a?.startsWith('PersonalGarmentFitTool/1.0'))).toBe(true);
  });
  test.each([['/gzip', '<p>zipped</p>'], ['/latin', '£20'], ['/odd', '£20']])('%s', async (p, text) => expect((await net().get(SHOP + p)).text).toBe(text));
  test.each([
    ['/big', 'too_large'], ['/bomb', 'too_large'], ['/slow', 'timeout'], ['/drip', 'timeout'], ['/bot', 'blocked'], ['/denied', 'blocked'], ['/legal', 'blocked'], ['/gone', 'not_found'], ['/zip', 'bad_type'], ['/oops', 'bad_status'], ['/cut', 'network'],
    ['/loop', 'bad_redirect'], ['/inside', 'unsafe_url'], ['/inner', 'unsafe_url'], ['/plain', 'bad_redirect'], ['/broken', 'bad_redirect'], ['/file', 'unsafe_url'], ['/forbidden', 'robots'], ['/private/x', 'robots'], ['/private/ok', 'not_found'],
  ])('%s gives %s', async (p, expected) => {
    expect(await code(net().get(SHOP + p))).toBe(expected);
    expect(hits.filter((h) => h === p).length).toBeLessThanOrEqual(p === '/loop' ? 5 : 1);
    expect(hits).not.toContain('/private/x');
  });
  test('a failure is never tried again here, because the queue does that', async () => {
    await code(net().get(`${SHOP}/oops`));
    expect(hits).toEqual(['/robots.txt', '/oops']);
  });
  test('a key does not follow a redirect to another host', async () => {
    expect(await code(net().get(`${SHOP}/key`, { api: true, headers: { 'x-key': 'k' } }))).toBe('bad_redirect');
    expect(hits).toEqual(['/key']);
  });
  test('leaves a second between two requests to one shop', async () => {
    const n = net({ gapMs: 150 });
    const started = Date.now();
    await Promise.all([n.get(`${SHOP}/ok`), n.get(`${SHOP}/ok?2`), n.get(`${SHOP}/ok?3`)]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
  });
});

describe('robots', () => {
  test.each([['moved', 'robots'], ['500', 'robots'], ['404', 'ok'], [`User-agent: *\nDisallow: /${'*a'.repeat(30)}$`, 'robots'], [`User-agent: *\nDisallow: /${' '.repeat(5000)}x`, 'robots']])('%s', async (file, expected) => {
    robots = file;
    expect(await code(net().get(`${SHOP}/ok`))).toBe(expected);
  });
  test('the file is read once', async () => {
    const n = net();
    await Promise.all([n.get(`${SHOP}/ok`), n.get(`${SHOP}/ok?2`)]);
    expect(hits.filter((h) => h === '/robots.txt')).toHaveLength(1);
  });
});

describe('limits', () => {
  test.each([['/busy', 115, 120], ['/later', 240, 301]])('%s leaves the shop alone for as long as it asked', async (p, low, high) => {
    const n = net();
    expect(await code(n.get(SHOP + p))).toBe('rate_limited');
    expect(n.waitSeconds).toBeGreaterThanOrEqual(low);
    expect(n.waitSeconds).toBeLessThanOrEqual(high);
    const before = hits.length;
    const next = net();
    expect(await code(next.get(`${SHOP}/ok`))).toBe('rate_limited');
    expect(next.waitSeconds).toBeGreaterThan(low - 5);
    expect(hits.length).toBe(before);
  });
  test('the time for everything together', async () => {
    const n = net({ budgetMs: 300, timeoutMs: 5000 });
    const started = Date.now();
    expect(await code(n.get(`${SHOP}/slow`))).toBe('timeout');
    expect(await code(n.get(`${SHOP}/ok`))).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(1500);
  });
  test('the size of everything together', async () => {
    const n = net({ budgetBytes: 300 });
    await n.get(`${SHOP}/ok`);
    expect(await code(n.get(`${SHOP}/big`))).toBe('too_large');
  });
  test('stops at once when the job is cancelled', async () => {
    const stop = new AbortController();
    const reading = code(net({ signal: stop.signal, timeoutMs: 5000 }).get(`${SHOP}/slow`));
    await vi.waitFor(() => expect(hits).toContain('/slow'));
    stop.abort();
    expect(await reading).toBe('network');
    expect(await code(net({ signal: stop.signal }).get(`${SHOP}/ok`))).toBe('network');
  });
});

describe('looking names up on Deno', () => {
  const missing = Object.assign(new Error('no records found for Query'), { name: 'NotFound' });
  const resolveDns = vi.fn<(host: string, type: string) => Promise<string[]>>();
  beforeEach(() => vi.stubGlobal('Deno', { resolveDns }));
  const read = () => code(createEdgeNet({ gapMs: 0, timeoutMs: 500, request: local }).get(`${SHOP}/ok`));
  test('a shop without IPv6', async () => {
    resolveDns.mockImplementation(async (_h, type) => { if (type === 'AAAA') throw missing; return ['93.184.216.34']; });
    expect(await read()).toBe('ok');
  });
  test('a private IPv6 answer beside a public one', async () => {
    resolveDns.mockImplementation(async (_h, type) => (type === 'AAAA' ? ['fd00::1'] : ['93.184.216.34']));
    expect(await read()).toBe('unsafe_url');
  });
  test('a lookup that broke is not taken for an empty one', async () => {
    resolveDns.mockImplementation(async (_h, type) => { if (type === 'AAAA') throw new Error('timed out'); return ['93.184.216.34']; });
    expect(await read()).toBe('network');
  });
});
