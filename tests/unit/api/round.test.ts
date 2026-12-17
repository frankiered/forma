import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { GET } from '@/app/api/cron/lists/route';
import { CATEGORY_IDS } from '@/domain/categories';
import { deps, replaceDeps, type Deps } from '@/server/services/deps';
import { openApp, type App } from './support/app';

const SECRET = 'invented-round-secret-0123456789abcdef';
let app: App;
let asked: (readonly string[])[] = [];
beforeAll(async () => { app = await openApp(); }, 60_000);
afterAll(() => app.close());
beforeEach(() => { asked = []; });
const call = (authorization?: string, secret: string | undefined = SECRET, taken = true) => {
  const before: Deps = deps();
  replaceDeps({ ...before, env: { ...before.env, CRON_SECRET: secret }, refreshLists: async (garments) => { asked.push(garments); return taken; } });
  return GET(new Request('https://forma.example/api/cron/lists', { headers: authorization ? { authorization } : {} })).finally(() => replaceDeps(before));
};

test('starts with the right secret only, and for every garment', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  for (const wrong of [undefined, 'Bearer ', `Bearer ${SECRET}x`, SECRET, 'Bearer undefined']) expect((await call(wrong)).status).toBe(401);
  expect(asked).toEqual([]);
  expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
  expect(asked).toEqual([CATEGORY_IDS]);
});
test('stays closed when no secret was set', async () => {
  const before = deps();
  replaceDeps({ ...before, env: { ...before.env, CRON_SECRET: undefined } });
  for (const given of ['Bearer ', 'Bearer undefined']) expect((await GET(new Request('https://forma.example/api/cron/lists', { headers: { authorization: given } }))).status).toBe(401);
  replaceDeps(before);
});
test('says so when the page reader did not take it', async () => expect((await call(`Bearer ${SECRET}`, SECRET, false)).status).toBe(502));
