/*
 * Keeps the empty shell of Forma on the device: one offline page and the static files every visitor gets.
 * It never stores an answer from the API or a page that belongs to a signed-in person.
 */
const CACHE = 'forma-__BUILD__';
const SHELL = '/offline';
const STATIC = /^\/(?:_next\/static\/|icons\/|cover\.webp$)/;
// Development rebuilds files under the same name, so there the network always comes first.
const LOCAL = ['localhost', '127.0.0.1'].includes(self.location.hostname);

async function keepShell() {
  // Asked for without cookies, so it can never be somebody's page.
  const page = await fetch(SHELL, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  if (!page.ok) throw new Error('No offline page');
  const html = await page.clone().text();
  const cache = await caches.open(CACHE);
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\\\s<>]+/g) ?? [])];
  await Promise.all(files.map((f) => cache.add(f).catch(() => undefined)));
  await cache.put(SHELL, page);
}

self.addEventListener('install', (e) => e.waitUntil(keepShell().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

async function fromNetwork(request) {
  const answer = await fetch(request);
  if (answer.ok) (await caches.open(CACHE)).put(request, answer.clone());
  return answer;
}
async function staticFile(request) {
  const kept = await caches.match(request);
  if (kept && !LOCAL) return kept;
  return fromNetwork(request).catch((error) => {
    if (kept) return kept;
    throw error;
  });
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (STATIC.test(url.pathname)) e.respondWith(staticFile(request));
  else if (request.mode === 'navigate') e.respondWith(fetch(request).catch(async () => (await caches.match(SHELL)) ?? Response.error()));
});
