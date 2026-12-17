import type { z } from 'zod';
import type { Job, importInput, pageInput } from '@/contract/v1';
import { host } from '@/domain/words';
import { adapterFor, storeFor } from '@/retailers';
import { attempt, type Db } from '../db/db';
import { camel, change, insert, lock } from '../db/rows';
import type { ParsedProduct } from '../import/types';
import { looksLikeBotCheck } from '../net/check';
import { pieceAt } from '../search/catalog';
import { isStale, storeOf } from './analysis';
import { Problem, gone } from './problem';
import { canonicalAddress, findProduct, getProduct, productAt, saveImported, type Product } from './products';
import { pageResult } from './results';
import { refreshSaved } from './saved';
import { shareWithSame } from './sharing';
import { applySearch } from './search';
import { getPreferences } from './settings';

export interface JobRow {
  id: string; kind: Job['kind']; status: Job['status']; code: Job['code']; message: string; url: string | null; store: string; payload: Record<string, unknown>; browserOk: boolean; dedupeKey: string | null; targetId: string | null;
  productId: string | null; attempts: number; retryAt: string | null; result: unknown; appliedAt: string | null; createdAt: string; updatedAt: string;
}
const MOST_WAITING = 20;
const MOST_A_DAY = 200;
const ACTIVE = "status in ('queued', 'running', 'waiting')";
const COLUMNS = 'id, kind, status, code, message, url, store, payload, browser_ok, dedupe_key, target_id, product_id, attempts, retry_at, applied_at, created_at, updated_at';

/** Read, but not taken in yet. People see that as still running, because the product or the results are not there. */
export const untaken = (j: JobRow): boolean => j.status === 'done' && !j.appliedAt;
export const jobView = (j: JobRow): Job => ({
  id: j.id, kind: j.kind, status: untaken(j) ? 'running' : j.status, message: j.message, code: j.code, atHome: j.status === 'failed' && j.code === 'needs_page' && j.browserOk, url: j.url, store: j.kind === 'search' ? null : storeOf(j.store, j.url), productId: j.productId, attempts: j.attempts, retryAt: j.retryAt, createdAt: j.createdAt, updatedAt: j.updatedAt,
});
const rows = async (db: Db, rest: string, params: unknown[] = []): Promise<JobRow[]> => (await db.query(`select ${COLUMNS} from jobs ${rest}`, params)).map((r) => camel<JobRow>(r));
async function jobRow(db: Db, id: string): Promise<JobRow> {
  const [j] = await rows(db, 'where id = $1', [id]);
  if (!j) throw gone('job');
  return j;
}
export const getJob = async (db: Db, id: string): Promise<Job> => jobView(await jobRow(db, id));
export const listJobs = async (db: Db, active?: boolean): Promise<Job[]> =>
  (await rows(db, `${active === undefined ? '' : `where ${active ? '' : 'not '}${ACTIVE}`} order by seq desc limit 100`)).map(jobView);

// Queueing ------------------------------------------------------------------------------
/** Whether a page may be asked for, and what to say when it may not. The store's own record decides. */
function wayTo(url: URL): { ask: boolean; browserOk: boolean; message: string } {
  const adapter = adapterFor(url);
  const name = storeFor(url)?.name ?? adapter.label;
  const browserOk = !!storeFor(url)?.retrieval.includes('browser');
  if (adapter.read) return { ask: true, browserOk, message: `Waiting to read the page at ${host(url.href)}` };
  return { ask: false, browserOk, message: browserOk ? `${name} opens only in a browser. The reader on your computer opens this page when it runs. You can also open it yourself, then share it with Forma.` : `${name} does not let tools read its pages. Open the page yourself, then share it with Forma.` };
}
const PAUSED = { status: 'failed', code: 'paused', message: 'Offline mode is on, so nothing was read. Turn it off in your preferences, or share the page from your browser.' } as const;
const fresh = { attempts: 0, retryAt: null, lease: null, leaseUntil: null, askedAt: null, asked: 0, result: null, appliedAt: null };

/** Work costs the shops and the free limits something, so there is an end to how much one person can ask for. */
export async function checkLimits(db: Db): Promise<void> {
  const [n] = await db.query<{ active: number; today: number }>(`select count(*) filter (where ${ACTIVE})::int as active, count(*) filter (where created_at > now() - interval '1 day')::int as today from jobs`);
  if (n!.active >= MOST_WAITING) throw new Problem('rate_limited', 'Forma is still reading the pages you added. Wait for a few to finish.', { retryAfter: 60 });
  if (n!.today >= MOST_A_DAY) throw new Problem('rate_limited', 'That is the most Forma can read in one day. Try again tomorrow.', { retryAfter: 3600 });
}

async function queue(db: Db, kind: 'import' | 'refresh', url: URL, canonical: string, o: { sharedUrl: string; via: string; fresh: boolean; light: boolean }): Promise<Job> {
  // Two devices that share the same link at once wait here for each other.
  await lock(db, 'jobs');
  const [open] = await rows(db, `where dedupe_key = $1 and ${ACTIVE}`, [canonical]);
  if (open) return jobView(open);
  const productId = await productAt(db, canonical);
  const product = productId ? await findProduct(db, productId) : null;
  const [last] = await rows(db, 'where dedupe_key = $1 order by seq desc limit 1', [canonical]);
  if (kind === 'import' && product && !o.fresh && !isStale(product.fetchedAt)) {
    if (last?.status === 'done' && last.productId === product.id) return jobView(last);
    const [done] = await insert<JobRow>(db, 'jobs', [{ kind, status: 'done', message: 'You already have this one', url: canonical, store: product.retailer, via: o.via, dedupeKey: last?.code === 'needs_page' ? null : canonical, productId: product.id, appliedAt: new Date().toISOString() }]);
    return jobView(done!);
  }
  const way = wayTo(url);
  const listed = way.ask ? null : await pieceAt(db, canonical);
  if (listed) return fromShelf(db, kind, canonical, listed, product, way.browserOk, o);
  if (!way.ask && last?.status === 'failed' && last.code === 'needs_page') return jobView(last);
  await checkLimits(db);
  const start = (await getPreferences(db)).offline ? PAUSED : way.ask ? { status: 'queued', message: way.message } : { status: 'failed', code: 'needs_page', message: way.message };
  const [row] = await insert<JobRow>(db, 'jobs', [{
    kind, ...start, url: canonical, store: adapterFor(url).id, via: o.via, dedupeKey: canonical, browserOk: way.browserOk, targetId: product?.id, payload: { fresh: o.fresh, light: o.light, sharedUrl: o.sharedUrl },
  }]);
  return jobView(row!);
}
/**
 * A store that the server may not open has told its list to the reader at home, so the piece is here already. Where the list has no sizes, the page itself
 * still waits for that reader as a second job. It is the newer of the two, because the reader takes only the newest job for a page.
 */
async function fromShelf(db: Db, kind: 'import' | 'refresh', canonical: string, { product: listed, whole }: NonNullable<Awaited<ReturnType<typeof pieceAt>>>, before: Product | null, browserOk: boolean, o: { sharedUrl: string; via: string }): Promise<Job> {
  const sized = listed.variants.some((v) => v.size);
  const name = storeFor(new URL(canonical))?.name ?? 'The store';
  const notes = sized ? listed.notes : [...listed.notes, `${name}’s list does not name its sizes. They follow when the reader on your computer has opened the page, or when you share the page with Forma.`];
  // Sizes from a page that was read before are worth more than a newer list without any.
  const done = before?.sizes.length && !sized ? { status: 'done' as const, code: 'ok' as const, message: 'You already have this one', productId: before.id } : await store(db, { ...listed, notes }, adapterFor(new URL(o.sharedUrl)).chosen?.(new URL(o.sharedUrl), listed) ?? null, before?.id ?? null);
  const row = { kind, url: canonical, store: listed.retailer, via: o.via, dedupeKey: canonical };
  const [job] = await insert<JobRow>(db, 'jobs', [{ ...row, ...done, appliedAt: new Date().toISOString() }]);
  if (!whole && browserOk && done.productId) await insert(db, 'jobs', [{ ...row, kind: 'refresh', status: 'failed', code: 'needs_page', message: 'The sizes follow when the reader on your computer has opened the page.', browserOk, targetId: done.productId, payload: { fresh: true, light: false, sharedUrl: o.sharedUrl } }]);
  return jobView(job!);
}

export async function queueImport(db: Db, input: z.output<typeof importInput>): Promise<Job> {
  const { url, canonical } = canonicalAddress(input.url);
  return queue(db, 'import', url, canonical, { sharedUrl: url.href, via: input.via, fresh: input.fresh, light: false });
}
export async function queueRefresh(db: Db, productId: string): Promise<Job> {
  const { canonicalUrl } = await getProduct(db, productId);
  if (!canonicalUrl) throw new Problem('invalid', 'This product was typed in by hand, so there is no page to read again.');
  return queue(db, 'refresh', new URL(canonicalUrl), canonicalUrl, { sharedUrl: canonicalUrl, via: '', fresh: true, light: true });
}

export async function cancelJob(db: Db, id: string): Promise<Job> {
  await db.query(`update jobs set status = 'cancelled', code = 'cancelled', message = 'Stopped', lease = null, lease_until = null, retry_at = null where id = $1 and ${ACTIVE}`, [id]);
  return getJob(db, id);
}
export async function retryJob(db: Db, id: string): Promise<Job> {
  await lock(db, 'jobs');
  const j = await jobRow(db, id);
  if (j.status !== 'failed' && j.status !== 'cancelled') return jobView(j);
  const [open] = j.dedupeKey ? await rows(db, `where dedupe_key = $1 and ${ACTIVE}`, [j.dedupeKey]) : [];
  if (open) return jobView(open);
  const way = j.url ? wayTo(new URL(j.url)) : { ask: true, message: 'Waiting to search the stores' };
  if (!way.ask) return jobView(j);
  await checkLimits(db);
  await change(db, 'jobs', id, (await getPreferences(db)).offline ? PAUSED : { ...fresh, status: 'queued', code: 'ok', message: way.message });
  return getJob(db, id);
}

// Asking the reader ------------------------------------------------------------------------
/**
 * Names the jobs that the page reader should be told about now, and notes that it was told. Every request about jobs calls this,
 * so a message that got lost, a reader that vanished and a pause that has ended are all picked up while someone is looking.
 */
export async function jobsToAsk(db: Db): Promise<string[]> {
  const silent = "asked_at < now() - interval '15 seconds'";
  await db.query(`update jobs set status = 'failed', code = 'network', lease = null, lease_until = null, message = 'The page reader could not be reached. Try again later, or share the page from your browser.'
    where status = 'queued' and asked - attempts >= 4 and ${silent}`);
  await db.query("update jobs set status = 'failed', code = 'network', lease = null, lease_until = null, message = 'The page could not be read after three tries. Try again later, or share the page from your browser.' where status = 'running' and attempts >= 3 and lease_until < now()");
  const asked = await db.query<{ id: string; seq: number }>(`update jobs set asked_at = now(), asked = asked + 1 where id in (
      select id from jobs where (asked_at is null or ${silent}) and (status = 'queued' or (status = 'waiting' and retry_at <= now()) or (status = 'running' and lease_until < now()))
      order by seq limit greatest(0, 3 - (select count(*) from jobs where status = 'running' and lease_until >= now()))
    ) returning id, seq`);
  return asked.sort((a, b) => a.seq - b.seq).map((r) => r.id);
}

// Finishing --------------------------------------------------------------------------------
const end = (db: Db, id: string, code: Job['code'], message: string) => change(db, 'jobs', id, { status: 'failed', code, message, result: null, appliedAt: new Date().toISOString() });

/**
 * Turns finished work into products and search results, in the transaction that first sees it. Safe to repeat: a job is applied once,
 * and its large raw result is cleared in the same step. A result that makes no sense ends that job only.
 */
export async function finishJobs(db: Db): Promise<void> {
  const ids = await db.query<{ id: string }>("select id from jobs where status = 'done' and applied_at is null order by seq limit 10");
  for (const { id } of ids) {
    // Whoever comes second waits here, and then finds nothing left to do.
    const [row] = await db.query(`select ${COLUMNS}, result from jobs where id = $1 and status = 'done' and applied_at is null for update`, [id]);
    if (!row) continue;
    const job = camel<JobRow>(row);
    const done = await attempt(db, () => (job.kind === 'search' ? applySearch(db, job.id, job.result) : applyPage(db, job)));
    if (!done.ok) await end(db, id, 'failed', 'The page was read, but what came back made no sense. You can share the page from your browser, or type the product in.');
    else if (done.value) await change(db, 'jobs', id, { ...done.value, result: null, appliedAt: new Date().toISOString() });
  }
}

async function applyPage(db: Db, job: JobRow): Promise<Partial<JobRow>> {
  const { product, chosen } = pageResult.parse(job.result);
  return store(db, product, chosen, job.targetId);
}
async function store(db: Db, product: ParsedProduct, chosen: { colour: string; size: string } | null, targetId: string | null): Promise<Partial<JobRow>> {
  if (!product.title || !product.retailer) return { status: 'failed', code: 'not_a_product', message: 'No product was found on that page. Open the product itself, or enter it by hand.' };
  if (targetId && !(await findProduct(db, targetId))) return { status: 'failed', code: 'not_found', message: 'You deleted this product while its page was being read.' };
  const productId = await saveImported(db, product, chosen, targetId);
  // An extra. The page itself was read, so trouble here must not lose it.
  await attempt(db, () => shareWithSame(db, productId));
  await refreshSaved(db, productId);
  return { status: 'done', code: 'ok', message: 'Read', productId, store: product.retailer };
}

/** Reads a page that the person has open. Nothing is fetched, so this also works for a store that refuses tools. */
export async function importPage(db: Db, input: z.output<typeof pageInput>): Promise<Job> {
  const { url, canonical } = canonicalAddress(input.url);
  if (looksLikeBotCheck(input.html)) throw new Problem('invalid', 'That page is still asking whether you are a person. Finish that, wait for the product, then share it again.');
  const adapter = adapterFor(url);
  const read = await attempt(db, async () => {
    const at = new Date().toISOString();
    const parsed = adapter.parse([{ url: url.href, text: input.html, kind: 'page' }, ...input.panels.map((text) => ({ url: url.href, text, kind: 'panel' as const }))], canonical, at);
    return pageResult.parse({ product: parsed, chosen: adapter.chosen?.(url, parsed) ?? null });
  });
  await lock(db, 'jobs');
  const productId = await productAt(db, canonical);
  const result = read.ok ? await store(db, read.value.product, read.value.chosen, productId) : { status: 'failed' as const, code: 'failed' as const, message: 'That page could not be read. You can type the product in, or paste its size chart.' };
  const [waiting] = await rows(db, `where dedupe_key = $1 and (${ACTIVE} or (status = 'failed' and code = 'needs_page')) order by seq desc limit 1`, [canonical]);
  const values = { ...fresh, ...result, appliedAt: new Date().toISOString() };
  if (waiting) {
    await change(db, 'jobs', waiting.id, values);
    return getJob(db, waiting.id);
  }
  const [row] = await insert<JobRow>(db, 'jobs', [{ kind: 'import', url: canonical, via: input.via, dedupeKey: canonical, ...values, store: adapter.id }]);
  return jobView(row!);
}

// Clearing away ------------------------------------------------------------------------------
/** Runs when the app is opened. The free database is small, and none of this is worth keeping. Predictions, outcomes and deletions are never touched. */
export async function tidy(db: Db): Promise<void> {
  await db.query("select set_config('app.quiet', 'on', true)");
  await db.query("delete from jobs where status in ('done', 'failed', 'cancelled') and updated_at < now() - interval '30 days'");
  await db.query("delete from idempotency_keys where created_at < now() - interval '2 days'");
  await db.query(`update jobs set result = null, applied_at = now(), status = 'failed', code = 'failed', message = 'This was read, but not collected in time. Try it again.'
    where result is not null and applied_at is null and updated_at < now() - interval '7 days' and status in ('done', 'failed', 'cancelled')`);
  await db.query("select set_config('app.quiet', '', true)");
}
