/**
 * The reader at home. Two stores, Zara and Massimo Dutti, open for a person's browser and not for a server. This opens them in a Chrome window on this
 * computer, puts their lists on the shelf that Forma searches, and opens the product pages that somebody asked for in Forma.
 *
 *   npm run home                 reads what is older than a day, then waits for links until it is closed
 *   npm run home -- --once       reads what is older than a day and what waits, then ends. For a daily task
 *   npm run home -- --quiet      nobody is there, so a shop that asks for a person is left alone at once
 *   npm run home -- --store zara --garment jacket        only these
 *   npm run home -- --once --again                       also what was read today
 *
 * The key is read from a file outside this folder: FORMA_HOME_SECRETS, or forma-secrets/supabase.json in this person's local application data.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CATEGORY_IDS, type CategoryId } from '@/domain/categories';
import { STORE_MANIFESTS, adapterFor } from '@/retailers';
import { createQueue } from '../supabase/functions/retrieve/jobs';
import { readLink } from './links';
import { readLists } from './lists';
import { pausesIn } from './pauses';
import { openWindow, type ShopWindow } from './window';

const { values: o } = parseArgs({ options: { once: { type: 'boolean' }, quiet: { type: 'boolean' }, again: { type: 'boolean' }, store: { type: 'string', multiple: true }, garment: { type: 'string', multiple: true } } });
const local = process.env.LOCALAPPDATA ?? join(homedir(), '.local', 'share');
const folder = join(local, 'forma-home');
const say = (text: string) => console.log(`${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}  ${text}`);
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const secrets = (() => {
  try {
    const s = JSON.parse(readFileSync(process.env.FORMA_HOME_SECRETS ?? join(local, 'forma-secrets', 'supabase.json'), 'utf8')) as { url?: string; keys?: { service_role?: string } };
    if (s.url && s.keys?.service_role) return { url: s.url, key: s.keys.service_role };
  } catch { /* said below, without the file's words */ }
  console.error('The file with the address and the key was not found, or is not complete. See docs/operations/home-reader.md.');
  process.exit(2);
})();

const queue = createQueue(secrets.url, secrets.key);
const pauses = pausesIn(join(folder, 'pauses.json'));
const stores = STORE_MANIFESTS.filter((m) => adapterFor(new URL(m.home)).windowLists && (!o.store?.length || o.store.includes(m.id))).map((m) => m.id);
const garments = CATEGORY_IDS.filter((g) => !o.garment?.length || o.garment.includes(g)) as CategoryId[];

// The window is there only while something is read.
let shown: Promise<ShopWindow> | null = null;
const shop = () => (shown ??= openWindow({ profile: join(folder, 'profile'), attended: !o.quiet, say }));
const lazy: Pick<ShopWindow, 'section' | 'product'> = { section: async (...a) => (await shop()).section(...a), product: async (...a) => (await shop()).product(...a) };
async function hide(): Promise<void> {
  const open = shown;
  shown = null;
  await (await open?.catch(() => null))?.close().catch(() => undefined);
}

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stopping = true; void hide().then(() => process.exit(0)); });

const REST_MS = 15_000;
const LOOK_AGAIN_MS = 3 * 3_600_000;
const IDLE_MS = 2 * 60_000;
const lists = () => readLists({ stores, garments, shop: lazy, catalog: o.again ? { ...queue, recent: async () => [] } : queue, pauses, say, rest: () => wait(REST_MS * (0.8 + Math.random() * 0.6)) });

let [nextLists, lastWork, quiet] = [0, Date.now(), 0];
say(`Looking after ${stores.length} stores. Close this window to stop.`);
while (!stopping) {
  try {
    // A person who waits comes before the daily round.
    const job = await queue.claimForBrowser();
    if (job) {
      await readLink(job, { queue, shop: lazy, pauses, say });
      [lastWork, quiet] = [Date.now(), 0];
      continue;
    }
    if (Date.now() >= nextLists) {
      await lists();
      [nextLists, lastWork] = [Date.now() + LOOK_AGAIN_MS, Date.now()];
      continue;
    }
    if (o.once) break;
    if (Date.now() - lastWork > IDLE_MS) await hide();
  } catch (error) {
    // Addresses and keys never reach the screen.
    say(error instanceof Error && error.name === 'Error' && /^The job queue/.test(error.message) ? error.message : 'Something went wrong. It is tried again in a while.');
    await hide();
    if (o.once) { process.exitCode = 1; break; }
    await wait(60_000);
  }
  await wait(Math.min(30_000, 5000 * 1.3 ** quiet++));
}
await hide();
