import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { searchFilters, type Job, type SearchHit, type SearchState } from '@/contract/v1';
import { closestIn, labelSize } from '@/domain/labelSize';
import { list } from '@/domain/words';
import { STORE_MANIFESTS, storeById } from '@/retailers';
import type { StoreManifest } from '@/retailers/contract';
import type { Db } from '../db/db';
import { camel, insert, lock } from '../db/rows';
import type { ParsedProduct } from '../import/types';
import { MOST, askedWords, byWords, dueLists, fromCatalog, missingIn, wordsOf } from '../search/catalog';
import { readEntry, understood } from '../search/entry';
import { matchFilters, type Match } from '../search/filters';
import { planSearch, type SearchPlan } from '../search/plan';
import { forStores, requestMessages, withFilters, type ShoppingQuery } from '../search/query';
import { factsOf, hitFrom, oncePerPiece, rankHits, searchHits } from '../search/rank';
import { closestOf, evaluateProduct, storeOf, type Evaluated } from './analysis';
import { checkLimits, getJob, jobView, queueImport, untaken, type JobRow } from './jobs';
import { scoring, type Scoring } from './predictions';
import type { SearchWork } from './ports';
import { gone } from './problem';
import { listProducts, resolveSizes, sizeName, type Product } from './products';
import { searchResult } from './results';
import { getPreferences } from './settings';

/** What a web search found, already matched and scored. Pieces from the stores' lists are not kept here: they are looked up again, so their price and stock are today's. */
type Live = Pick<SearchState, 'messages'> & { hits: SearchHit[]; unverified: { url: string; title: string; reason: string }[]; /** Nobody was asked, so only the person's own products count. */ ownOnly?: boolean };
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
  return verdictOf(e);
}
/** A garment that is never scored, or whose numbers nobody has read yet, has no verdict at all. That is not the same as too few numbers. */
const verdictOf = (e: Evaluated): { verdict: SearchHit['verdict']; closestSize: string | null } => {
  const about = e.bySize.get(e.focus ?? '');
  return { verdict: about?.calibrated ? about.verdict : null, closestSize: closestOf(e) };
};

function savedHits(products: Product[], query: ShoppingQuery, ctx: Scoring, likedBrands: string[]): SearchHit[] {
  return rankHits(products.flatMap((p) => {
    const parsed = asParsed(p);
    const match = matchFilters({ ...factsOf(parsed), category: p.category }, query);
    if (match.status === 'excluded') return [];
    const e = evaluateProduct(p, ctx);
    return [{
      ...hitFrom(parsed, match), url: p.canonicalUrl ?? '', store: storeOf(p.retailer, p.canonicalUrl), checkedAt: p.fetchedAt, productId: p.id,
      sizesInStock: [...new Set(p.variants.filter((v) => v.availability === 'in_stock').map(sizeName).filter(Boolean))], ...verdictOf(e),
    }];
  }), { likedBrands });
}

const MOST_SHOWN = 60;
const MOST_OPENED = 12;
const MOST_OPENED_PER_STORE = 3;
const measured = (m: StoreManifest | undefined) => !!m && ['verified', 'partial'].includes(m.capabilities.measurements.status) && m.retrieval.includes('http');

/**
 * A price in another currency cannot be held against a limit, so it counts 5 and goes behind those that can. A pound and a euro have been worth more than
 * 92 cents for over twenty years, so one of those with a number above a limit in dollars is taken as over it and goes last.
 */
function beyond(query: ShoppingQuery, hit: SearchHit): number {
  if (query.maxPrice === null || hit.priceFrom === null || hit.currency === query.currency) return 0;
  return query.currency === 'USD' && ['EUR', 'GBP'].includes(hit.currency) && hit.priceFrom > query.maxPrice ? 100 : 5;
}

/** Everything the stores' lists hold for this request, matched, scored and in order. `toOpen` are pages that would tell how the best of them fit. */
async function shelf(db: Db, query: ShoppingQuery, ctx: Scoring, likedBrands: string[], stores: string[]): Promise<{ hits: SearchHit[]; messages: string[]; toOpen: string[]; behind: Map<string, number> }> {
  if (!query.clear || !stores.length) return { hits: [], messages: [], toOpen: [], behind: new Map() };
  const looked = await fromCatalog(db, query, stores);
  const { pieces, few, heard, unheard, missing, lacks, mentions } = byWords(looked.flatMap((p) => {
    const match = matchFilters(factsOf(p.product), query);
    return match.status === 'excluded' ? [] : [{ ...p, match }];
  }), query);
  const rated = pieces.map((p) => {
    const { product } = p;
    // What the store does not say is not confirmed. An unnamed fabric is in the list of filters already.
    const unsaid = lacks(p).filter((w) => !query.composition.includes(w));
    const match: Match = unsaid.length ? { ...p.match, status: 'possible', unknown: [...p.match.unknown, ...unsaid] } : p.match;
    // Most pieces have no measurements yet, so there is nothing to score.
    const advice = product.measurements.length ? null : labelSize({ ...product, sizes: [...new Set(product.variants.map(sizeName).filter(Boolean))] }, ctx.labelBody, ctx.usualSize);
    const hit = { ...hitFrom(product, match), ...(product.measurements.length ? score(product, ctx) : { verdict: null, closestSize: closestIn(advice) }) };
    const yours = advice?.sizes ?? product.variants.map(sizeName).filter((s) => s.toLowerCase() === ctx.usualSize.trim().toLowerCase());
    const soldOut = hit.sizesInStock.length > 0 && yours.length > 0 && !yours.some((s) => hit.sizesInStock.includes(s));
    return { ...p, hit: { ...hit, start: advice && hit.availability !== 'out_of_stock' ? { size: advice.spoken, soldOut } : null }, gone: hit.availability === 'out_of_stock' ? 5 : soldOut ? 3 : 0 };
  });
  // A word that tells kinds apart counts 20, one that only describes counts 2. What nobody can buy goes behind a piece that lacks a description.
  const behind = new Map(rated.map((p) => [p.product.url, missing(p) * 2 + p.gone + beyond(query, p.hit)]));
  const hits = oncePerPiece(rankHits(rated.map((p) => p.hit), { likedBrands, behind }));

  const byUrl = new Map(rated.map((p) => [p.product.url, p]));
  const opened = new Map<string, number>();
  const toOpen = (query.category === 'tshirt' ? hits.slice(0, MOST_SHOWN) : []).filter((h) => {
    const n = opened.get(h.store?.id ?? '') ?? 0;
    if (byUrl.get(h.url)!.opened || n >= MOST_OPENED_PER_STORE || h.availability === 'out_of_stock' || !measured(storeById(h.store?.id ?? ''))) return false;
    opened.set(h.store!.id, n + 1);
    return true;
  }).slice(0, MOST_OPENED).map((h) => h.url);
  const said = few ? hits.slice(0, MOST_SHOWN).filter((h) => mentions(byUrl.get(h.url)!)).length : 0;
  const messages = [
    ...(unheard.length && hits.length ? [`No piece mentions ${list(unheard)}${unheard.length === askedWords(query).telling.length ? ', so these are the nearest there are' : ''}.`] : []),
    ...(said ? [`Only ${said} ${said === 1 ? 'piece mentions' : 'pieces mention'} ${heard.join(' or ')}. The others are the nearest there are.`] : []),
    ...(hits.length > MOST_SHOWN ? [`These are the best ${MOST_SHOWN} of ${looked.length < MOST ? hits.length : 'many'}. Add a color, a price or a store to see others.`] : []),
  ];
  return { hits: hits.slice(0, MOST_SHOWN), messages, toOpen, behind };
}

/** Answers from what is known. Lists that are missing or old are read again in the background, and so are pages that tell how the best pieces fit. */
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

  const ownOnly = !query.clear ? 'Nothing was searched' : preferences.offline ? 'Offline mode is on, so only your own products were searched' : null;
  const lists = ownOnly ? [] : await dueLists(db, query.category, plan.ask);
  const pages = ownOnly ? [] : (await shelf(db, query, await scoring(db), preferences.brands, plan.ask)).toOpen;
  const words = !ownOnly && webSearchIsOn() ? { query: forStores(query), domains: plan.domains } : undefined;
  const work: SearchWork | null = lists.length || pages.length || words ? { garment: query.category, lists, pages, ...(words ? { words } : {}) } : null;
  if (work) await checkLimits(db);
  const [job] = await insert<JobRow>(db, 'jobs', [{
    kind: 'search', via: 'search', dedupeKey,
    ...(work ? { status: 'queued', message: lists.length ? `Looking at ${lists.length} ${lists.length === 1 ? 'store' : 'stores'}` : 'Looking closer at the best pieces', payload: work } : { status: 'done', message: ownOnly ?? 'Search finished', appliedAt: new Date().toISOString() }),
  }]);
  // The words are kept without the personal details that were taken out of them.
  await insert(db, 'searches', [{ id: job!.id, text: query.removed.length ? describe(query) : text, filters, query, live: work ? null : { hits: [], unverified: [], messages: [], ownOnly: !!ownOnly } }]);
  return getSearch(db, job!.id);
}
/** The service itself is set up with its key on the page reader. This says that it is there, so that a search waits for it. */
const webSearchIsOn = (): boolean => process.env.FORMA_WEB_SEARCH === 'on';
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
  const web: Live = row.live ?? (partial ? await liveFrom(db, row.query, partial, ctx).catch(() => null) : null) ?? { hits: [], unverified: [], messages: [] };
  const known = web.ownOnly ? { hits: [], messages: [], behind: new Map<string, number>() } : await shelf(db, row.query, ctx, likedBrands, plan.ask);
  const behind = new Map([...web.hits.map((h) => [h.url, missingIn(wordsOf(h), row.query) * 2 + (h.availability === 'out_of_stock' ? 5 : 0)] as const), ...known.behind]);
  const live = web.hits.length ? oncePerPiece(rankHits([...known.hits, ...web.hits], { likedBrands, behind })).slice(0, MOST_SHOWN) : known.hits;
  // Something found earlier may have been saved, or deleted, since then.
  const saved = new Map(products.flatMap((p) => (p.canonicalUrl ? [[p.canonicalUrl, p.id] as const] : [])));
  return {
    job, understood: understood(row.query), saved: savedHits(products, row.query, ctx, likedBrands), live: live.map((h) => ({ ...h, store: h.store ?? storeOf('', h.url), productId: saved.get(h.url) ?? null, start: h.start ?? null })),
    unverified: web.unverified.map((u) => ({ ...u, store: storeOf('', u.url) })), openAtStore: plan.openAtStore, messages: [...new Set([...requestMessages(row.query), ...plan.messages, ...known.messages, ...web.messages])],
  };
}

export const listSearches = async (db: Db): Promise<{ id: string; text: string; createdAt: string }[]> =>
  (await db.query('select id, text, created_at from searches order by seq desc limit 50')).map((r) => camel(r));
/** Forgets the words, what was found, and the work that looked for it. */
export async function forgetSearches(db: Db): Promise<void> {
  await db.query('delete from searches');
  await db.query("delete from jobs where kind = 'search'");
}
