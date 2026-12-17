import { createServer, type Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { openWindow, Refused, type ShopWindow } from '../../home/window';

/** An invented shop that behaves like the two real ones. */
const pages: Record<string, (hit: number) => { status?: number; body: string; headers?: Record<string, string> }> = {
  '/robots.txt': () => ({ body: 'User-agent: *\nDisallow: /private' }),
  '/late': () => ({ body: '<h1>Coats</h1><div style="height:4000px"></div><script>setTimeout(() => fetch("/list?page=1"), 1500); addEventListener("scroll", () => { if (!window.more) { window.more = 1; fetch("/list?page=2"); } })</script>' }),
  '/inside': () => ({ body: '<h1>Shirts</h1><script>window.list = {"pieces":1}</script>' }),
  '/list': () => ({ body: '{"ok":true}' }),
  '/check': () => ({ body: '<title>Just a moment...</title><div id="challenge-running"></div><div class="cf-challenge">Checking your browser before accessing</div>' }),
  // Chrome answers this one by itself within a moment, and no person ever sees it.
  '/silent': (hit) => ({ body: hit === 1 ? '<p>One moment</p><script>fetch("/_sec/verify?provider=interstitial", { method: "POST" }).then(() => location.reload())</script>' : '<h1>Coats</h1><script>fetch("/list?page=1")</script>' }),
  '/_sec/verify': () => ({ body: '{}' }),
  '/denied': () => ({ status: 403, body: 'no' }),
  '/busy': () => ({ status: 429, body: 'slow down', headers: { 'retry-after': '120' } }),
  '/gone': () => ({ status: 404, body: 'gone' }),
  '/private': () => ({ body: 'not for tools' }),
  '/tee': () => ({ body: '<h1 id="name">Tee</h1><button id="guide" onclick="document.getElementById(\'panel\').hidden = false">Size guide</button><button id="bag" onclick="fetch(\'/bag\')">Add to bag</button><div id="panel" hidden><button class="size" onclick="document.getElementById(\'cm\').textContent = \'S 50 cm\'">S</button><button class="size" onclick="document.getElementById(\'cm\').textContent = \'M 53 cm\'">M</button><p id="cm"></p></div>' }),
};
let server: Server;
let shop: ShopWindow;
let profile: string;
let base: string;
const asked: string[] = [];

test.beforeAll(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'There is one kind of window');
  server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname;
    asked.push(path);
    const page = pages[path]?.(asked.filter((p) => p === path).length) ?? { status: 404, body: '' };
    response.writeHead(page.status ?? 200, { 'content-type': path === '/list' ? 'application/json' : 'text/html', ...page.headers }).end(page.body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  profile = await mkdtemp(join(tmpdir(), 'forma-home-'));
  shop = await openWindow({ profile, attended: false, say: () => undefined, headless: true, scrollMs: 50, settleMs: 100, waitMs: 6000, mayOpen: (url) => url.origin === base });
});
test.afterAll(async () => {
  await shop?.close();
  server?.close();
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
});
const lists = { holds: (url: URL) => url.pathname === '/list' };

test('the reader at home waits for a list that comes late, and for the rest on the way down', async () => {
  const seen = await shop.section(`${base}/late`, lists);
  expect(seen.answers.map((a) => new URL(a.url).search).sort()).toEqual(['?page=1', '?page=2']);
  expect(seen.html).toContain('Coats');
});
test('the reader at home does not wait where the page holds its list', async () => {
  const began = Date.now();
  const seen = await shop.section(`${base}/inside`, { ...lists, inPage: (html) => (html.includes('"pieces"') ? {} : null) });
  expect(Date.now() - began).toBeLessThan(5000);
  expect(seen.answers).toEqual([]);
});
test('the reader at home takes no for an answer', async () => {
  for (const path of ['/check', '/silent', '/denied', '/private']) await expect(shop.section(`${base}${path}`, lists), path).rejects.toBeInstanceOf(Refused);
  expect(asked).not.toContain('/private');
  await expect(shop.section(`${base}/busy`, lists)).rejects.toMatchObject({ retryAfterSeconds: 120 });
  await expect(shop.section(`${base}/gone`, lists)).rejects.toThrow('That page is gone.');
  await expect(shop.section('https://another.example/', lists)).rejects.toBeInstanceOf(Refused);
});
test('the reader at home opens the size guide of a piece and nothing else', async () => {
  const sources = await shop.product(`${base}/tee`, { ready: '#name', openPanel: '#guide', panel: '#panel', sizeButtons: '.size' });
  expect(sources.map((s) => /<p id="cm">([^<]*)/.exec(s.text)?.[1])).toEqual(['S 50 cm', 'M 53 cm']);
  expect(asked).not.toContain('/bag');
});
