import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { searchFilters, type Job, type SearchHit, type SearchState } from '@/contract/v1';
import { STORE_MANIFESTS } from '@/retailers';
import type { Db } from '../db/db';
import { camel, insert, lock } from '../db/rows';
import type { ParsedProduct } from '../import/types';
import { readEntry, understood } from '../search/entry';
import { matchFilters } from '../search/filters';
import { planSearch, type SearchPlan } from '../search/plan';
import { forStores, requestMessages, withFilters, type ShoppingQuery } from '../search/query';
import { factsOf, hitFrom, rankHits, searchHits } from '../search/rank';
import { evaluateProduct, storeOf } from './analysis';
import { checkLimits, getJob, jobView, queueImport, untaken, type JobRow } from './jobs';
import { scoring, type Scoring } from './predictions';
import { gone } from './problem';
import { listProducts, resolveSizes, sizeName, type Product } from './products';
import { searchResult } from './results';
import { getPreferences } from './settings';

type Live = Pick<SearchState, 'messages'> & { hits: SearchHit[]; unverified: { url: string; title: string; reason: string }[] };
interface Row { id: string; text: string; filters: z.output<typeof searchFilters>; query: ShoppingQuery; live: Live | null; createdAt: string; updatedAt: string }

/** A stored product in the shape that every page reader produces, so search, matching and scoring see one kind of thing. */
export const asParsed = (p: Product): ParsedProduct => ({
  retailer: p.retailer, url: p.canonicalUrl ?? '', title: p.title, brand: p.brand, reference: p.reference, category: p.category, country: p.country, currency: p.currency, composition: p.composition, cut: p.cut, hemType: p.hemType, fitText: p.fitText,
  imageUrl: p.imageUrl, images: p.images, condition: p.condition, seller: p.seller ?? undefined, sold: p.sold, styleCode: p.styleCode, season: p.season, notes: [], rejected: [], evidence: [], fetchedAt: p.fetchedAt ?? '',
  variants: p.variants.map((v) => ({ colour: v.colour, size: v.size, length: v.length || undefined, price: v.price, currency: v.currency, availability: v.availability, note: v.note, url: v.sourceUrl, gtin: v.gtin || undefined, colourCode: v.colourCode || undefined })),
  measurements: p.measurements, bodyRanges: p.bodyRanges,
});
/** Scores a page that is not saved, with the same rules as one that is. */
function score(p: ParsedProduct, ctx: Scoring): { verdict: SearchHit['verdict']; closestSize: string | null } {
  const measurements = p.measurements.map((m, i) => ({ ...m, id: String(i), origin: 'import' as const, chosen: false, sourceUrl: p.url, country: p.country, fetchedAt: p.fetchedAt }));
  const e = evaluateProduct({ ...p, stretch: 'unknown', ...resolveSizes({ ...p, measurements }) }, ctx);
  return { verdict: e.bySize.get(e.focus ?? '')?.verdict ?? 'insufficient', closestSize: e.ranking.closest };
}

function savedHits(products: Product[], query: ShoppingQuery, ctx: Scoring, likedBrands: string[]): SearchHit[] {
  return rankHits(products.flatMap((p) => {
    const parsed = asParsed(p);
    const match = matchFilters({ ...factsOf(parsed), category: p.category }, query);
    if (match.status === 'excluded') return [];
    const e = evaluateProduct(p, ctx);
    return [{
      ...hitFrom(parsed, match), url: p.canonicalUrl ?? '', store: storeOf(p.retailer, p.canonicalUrl), checkedAt: p.fetchedAt, productId: p.id,
      sizesInStock: [...new Set(p.variants.filter((v) => v.availability === 'in_stock').map(sizeName).filter(Boolean))], verdict: e.bySize.get(e.focus ?? '')?.verdict ?? 'insufficient', closestSize: e.ranking.closest,
    }];
  }), { likedBrands });
}

/** Saved matches come back at once. The job then looks at the stores, and knows nothing about the person who asked. */
export async function startSearch(db: Db, text: string, filters: z.output<typeof searchFilters>): Promise<SearchState> {
  const found = readEntry(text);
  if (found.kind === 'url') return viewOf(db, await queueImport(db, { url: found.url, via: 'search', fresh: false }), null);

  const preferences = await getPreferences(db);
  const query = withFilters(found.query, filters, { maxPrice: preferences.priceCap, currency: preferences.currency });
  const plan = planSearch(query, STORE_MANIFESTS, { likedBrands: preferences.brands });
  await lock(db, 'jobs');
  const dedupeKey = `search:${createHash('sha256').update(JSON.stringify(query)).digest('hex')}`;
  const [open] = (await db.query("select * from jobs where dedupe_key = $1 and status in ('queued', 'running', 'waiting')", [dedupeKey])).map((r) => camel<JobRow>(r));
  if (open) return getSearch(db, open.id);
  const idle = !query.clear ? 'Nothing was searched' : preferences.offline ? 'Offline mode is on, so only your own products were searched' : null;
  if (!idle) await checkLimits(db);
  const [job] = await insert<JobRow>(db, 'jobs', [{
    kind: 'search', via: 'search', dedupeKey,
    ...(idle ? { status: 'done', message: idle, appliedAt: new Date().toISOString() } : { status: 'queued', message: 'Waiting to search the stores', payload: { query: forStores(query), plan } }),
  }]);
  // The words are kept without the personal details that were taken out of them.
  await insert(db, 'searches', [{ id: job!.id, text: query.removed.length ? describe(query) : text, filters, query, live: idle ? { hits: [], unverified: [], messages: [] } : null }]);
  return getSearch(db, job!.id);
}
const describe = (q: ShoppingQuery): string => [...q.colours, ...q.composition, ...q.fitWords, ...q.terms, q.category, ...q.brands, ...q.sizes].join(' ').slice(0, 200) || 'A search';

/** Matches, scores and orders what a job has found. Only the API can, because the job never had the size or the garments. */
async function liveFrom(db: Db, query: ShoppingQuery, raw: unknown, ctx: Scoring): Promise<Live> {
  const found = searchResult.parse(raw);
  const likedBrands = (await getPreferences(db)).brands;
  const { hits, messages } = searchHits(found.products.filter((p) => p.title && p.retailer).map((product) => ({ product, ...score(product, ctx) })), query, { likedBrands });
  return { hits, unverified: found.unverified, messages: [...new Set([...found.messages, ...messages])] };
}
/** The finished search keeps its short answer. The job's raw result is cleared by the caller. */
export async function applySearch(db: Db, id: string, raw: unknown): Promise<Partial<JobRow>> {
  const [row] = (await db.query('select * from searches where id = $1', [id])).map((r) => camel<Row>(r));
  if (row) await db.query('update searches set live = $2::jsonb where id = $1', [id, JSON.stringify(await liveFrom(db, row.query, raw, await scoring(db)))]);
  return { status: 'done', message: 'Search finished' };
}

export async function getSearch(db: Db, id: string): Promise<SearchState> {
  const [row] = (await db.query('select * from searches where id = $1', [id])).map((r) => camel<Row>(r));
  const [job] = (await db.query('select * from jobs where id = $1', [id])).map((r) => camel<JobRow>(r));
  if (!row && !job) throw gone('search');
  if (!row) return viewOf(db, await getJob(db, id), null);
  // The job is cleared away after a month. What it found is still here.
  const view: Job = job ? jobView(job) : { id, kind: 'search', status: 'done', message: 'Search finished', code: 'ok', url: null, store: null, productId: null, attempts: 0, retryAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt };
  return viewOf(db, view, row, job && (job.status === 'running' || untaken(job)) ? job.result : null);
}

async function viewOf(db: Db, job: Job, row: Row | null, partial: unknown = null): Promise<SearchState> {
  if (!row) return { job, understood: { ...searchFilters.parse({}), category: 'tshirt', fitWords: [] }, saved: [], live: [], unverified: [], openAtStore: [], messages: [] };
  const [ctx, products, { brands: likedBrands }] = [await scoring(db), await listProducts(db), await getPreferences(db)];
  const plan: SearchPlan = planSearch(row.query, STORE_MANIFESTS, { likedBrands });
  const live: Live = row.live ?? (partial ? await liveFrom(db, row.query, partial, ctx).catch(() => null) : null) ?? { hits: [], unverified: [], messages: [] };
  // Something found earlier may have been saved, or deleted, since then.
  const saved = new Map(products.flatMap((p) => (p.canonicalUrl ? [[p.canonicalUrl, p.id] as const] : [])));
  return {
    job, understood: understood(row.query), saved: savedHits(products, row.query, ctx, likedBrands), live: live.hits.map((h) => ({ ...h, store: h.store ?? storeOf('', h.url), productId: saved.get(h.url) ?? null })),
    unverified: live.unverified.map((u) => ({ ...u, store: storeOf('', u.url) })), openAtStore: plan.openAtStore, messages: [...new Set([...requestMessages(row.query), ...plan.messages, ...live.messages])],
  };
}

export const listSearches = async (db: Db): Promise<{ id: string; text: string; createdAt: string }[]> =>
  (await db.query('select id, text, created_at from searches order by seq desc limit 50')).map((r) => camel(r));
/** Forgets the words, what was found, and the work that looked for it. */
export async function forgetSearches(db: Db): Promise<void> {
  await db.query('delete from searches');
  await db.query("delete from jobs where kind = 'search'");
}
