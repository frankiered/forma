import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { searchFilters, searchView, type Job, type SearchHit, type SearchState } from '@/contract/v1';
import { BASIS, fitLine, list } from '@/domain/words';
import { STORE_MANIFESTS, storeById } from '@/retailers';
import type { StoreManifest } from '@/retailers/contract';
import type { Db } from '../db/db';
import { camel, insert, lock } from '../db/rows';
import type { ParsedProduct } from '../import/types';
import { askedWords, byWords, dueLists, fromCatalog, missingIn, sizesOffered, spelled, windowReads, wordsOf } from '../search/catalog';
import { readEntry, understood } from '../search/entry';
import { matchFilters, type Match } from '../search/filters';
import { storeNames } from '../search/names';
import { narrow, type Rated } from '../search/narrow';
import { planSearch, type SearchPlan } from '../search/plan';
import { forStores, requestMessages, withFilters, type ShoppingQuery } from '../search/query';
import { factsOf, hitFrom, oncePerPiece, rankHits, searchHits } from '../search/rank';
import { readSize } from '../search/size';
import { closestOf, evaluateProduct, storeOf, type Evaluated } from './analysis';
import { usualSizes } from './expect';
import { checkLimits, getJob, jobView, queueImport, untaken, type JobRow } from './jobs';
import { scoring, type Scoring } from './predictions';
import type { SearchWork } from './ports';
import { gone } from './problem';
import { listProducts, resolveSizes, sizeName, type Product, type Wearable } from './products';
import { searchResult } from './results';
import { getPreferences } from './settings';

/** What a web search found, already matched and scored. Pieces from the stores' lists are not kept here: they are looked up again, so their price and stock are today's. */
type Live = Pick<SearchState, 'messages'> & { hits: SearchHit[]; unverified: { url: string; title: string; reason: string }[]; /** Nobody was asked, so only the person's own products count. */ ownOnly?: boolean };
interface Row { id: string; text: string; filters: z.output<typeof searchFilters>; query: ShoppingQuery; live: Live | null; createdAt: string; updatedAt: string }

type View = z.output<typeof searchView>;
const USUAL_VIEW: View = searchView.parse({});
const picked = (text: string): string[] => text.split('|').map((x) => x.trim()).filter(Boolean);
/** In stock in the size that fits best, or else in the one that the person usually takes. */
const inMySize = (h: SearchHit, ctx: Scoring): boolean => h.sizesInStock.some((s) => s === h.closestSize || (!h.closestSize && spelled(s).toLowerCase() === spelled(ctx.usualSize).toLowerCase()));

/** A stored product in the shape that every page reader produces, so search, matching and scoring see one kind of thing. */
export const asParsed = (p: Product): ParsedProduct => ({
  retailer: p.retailer, url: p.canonicalUrl ?? '', title: p.title, brand: p.brand, reference: p.reference, category: p.category, country: p.country, currency: p.currency, composition: p.composition, cut: p.cut, hemType: p.hemType, fitText: p.fitText,
  imageUrl: p.imageUrl, images: p.images, condition: p.condition, seller: p.seller ?? undefined, sold: p.sold, styleCode: p.styleCode, season: p.season, notes: [], rejected: [], evidence: [], fetchedAt: p.fetchedAt ?? '',
  variants: p.variants.map((v) => ({ colour: v.colour, size: v.size, length: v.length || undefined, price: v.price, currency: v.currency, availability: v.availability, note: v.note, url: v.sourceUrl, gtin: v.gtin || undefined, colourCode: v.colourCode || undefined })),
  measurements: p.measurements, bodyRanges: p.bodyRanges,
});
/** What the engine needs of a page that is not saved. A piece on the shelf stays in memory, and so does what was worked out about it, because that is the same for everybody. */
const wearables = new WeakMap<ParsedProduct, Wearable>();
export function wearable(p: ParsedProduct): Wearable {
  const before = wearables.get(p);
  if (before) return before;
  const measurements = p.measurements.map((m, i) => ({ ...m, id: String(i), origin: 'import' as const, chosen: false, sourceUrl: p.url, country: p.country, fetchedAt: p.fetchedAt }));
  const known = resolveSizes({ ...p, measurements });
  // A used piece is one garment in one size. Where nobody names it, every answer would be a guess.
  const sizes = known.sizes.length || p.condition === 'used' ? [] : usualSizes(p);
  const now: Wearable = { ...p, category: p.category, stretch: 'unknown', condition: p.condition, ...known, ...(sizes.length ? { sizes, assumed: true as const } : {}) };
  wearables.set(p, now);
  return now;
}

/** `34` for two lengths of one waist, `34x32` for one of them, `M or L` for two that are as good as equal. */
function readable(sizes: string[]): string {
  const read = sizes.map(readSize);
  const name = (s: string, r: (typeof read)[number]) => (r.second ? `${[r.system, r.size].filter(Boolean).join(' ')}x${r.second}` : s);
  const waists = new Set(read.map((r) => `${r.system ?? ''}${r.size}`));
  if (sizes.length > 1 && waists.size === 1 && read.every((r) => r.second)) return [read[0]!.system, read[0]!.size].filter(Boolean).join(' ');
  return sizes.map((s, i) => name(s, read[i]!)).join(' or ');
}
type Call = Pick<SearchHit, 'verdict' | 'closestSize' | 'fit'> & { /** The sizes to try, as the store writes them. */ yours: string[] };
/** The answer for one piece. Where nothing can be said there is no verdict at all, and that is not the same as a bad one. */
export function callOf(e: Evaluated, inStock: string[]): Call {
  const yours = e.ranking.between?.sizes ?? (e.ranking.closest ? [e.ranking.closest] : (e.label?.sizes ?? []));
  const about = e.of(e.focus);
  const [likelihood, why] = e.label ? [e.label.likelihood, e.label.sentence] : [about?.likelihood ?? null, about?.verdictReasons[0] ?? ''];
  const soldOut = inStock.length > 0 && yours.length > 0 && !yours.some((s) => inStock.includes(s));
  // A size that the list does not name may be missing at the store, so it is advice and nothing to pick.
  const listed = e.assumed ? { yours: [], closestSize: null } : { yours, closestSize: closestOf(e) };
  if (likelihood === null || !yours.length) return { ...listed, verdict: null, fit: null };
  const [verdict, basis, size] = e.label ? ['try_first' as const, 'label' as const, e.label.spoken] : [about!.verdict, about!.basis ?? 'label', readable(yours)];
  return { ...listed, verdict, fit: { size, likelihood, basis, text: fitLine(verdict, likelihood, size, soldOut), rests: `${BASIS[basis]}.`, why, soldOut } };
}
const inStockOf = (p: ParsedProduct): string[] => p.variants.filter((v) => v.availability === 'in_stock').map(sizeName).filter(Boolean);
/** Judges a page that is not saved, with the same rules as one that is. */
function score(p: ParsedProduct, ctx: Scoring): Omit<Call, 'yours'> {
  const { yours: _yours, ...call } = callOf(evaluateProduct(wearable(p), ctx), inStockOf(p));
  return call;
}

function savedHits(products: Product[], query: ShoppingQuery, ctx: Scoring, likedBrands: string[]): Rated[] {
  const sizes = new Map(products.map((p) => [p.id, sizesOffered(asParsed(p))]));
  const hits = rankHits(products.flatMap((p) => {
    const parsed = asParsed(p);
    const match = matchFilters({ ...factsOf(parsed), category: p.category }, query);
    if (match.status === 'excluded') return [];
    const sizesInStock = [...new Set(inStockOf(parsed))];
    const { yours: _yours, ...call } = callOf(evaluateProduct(p, ctx), sizesInStock);
    return [{
      ...hitFrom(parsed, match), url: p.canonicalUrl ?? '', store: storeOf(p.retailer, p.canonicalUrl), checkedAt: p.fetchedAt, productId: p.id,
      sizesInStock, ...call,
    }];
  }), { likedBrands });
  return hits.map((hit) => ({ hit, sizes: sizes.get(hit.productId!) ?? [], mine: inMySize(hit, ctx), behind: 0 }));
}

/** The best of them are worth a closer look at their own pages. */
const CLOSER_LOOK = 60;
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

/** Stores that were named, open only in a browser window at home, and were never read there. Silence would look as if they sold nothing. */
async function neverRead(db: Db, query: ShoppingQuery): Promise<string[]> {
  const brandOf = new Map(storeNames(STORE_MANIFESTS).map((n) => [n.id, n.brand]));
  const named = STORE_MANIFESTS.filter((m) => (query.stores.includes(m.id) || query.brands.includes(brandOf.get(m.id)!)) && windowReads(m, query.category));
  if (!named.length) return [];
  const read = (await db.query<{ store: string }>('select store from shops.lists where garment = $1 and store = any($2) and read_at is not null', [query.category, named.map((m) => m.id)])).map((r) => r.store);
  return named.filter((m) => !read.includes(m.id)).map((m) => m.name);
}

/** Everything the stores' lists hold for this request, matched, scored and in order. `toOpen` are pages that would tell how the best of them fit. */
async function shelf(db: Db, query: ShoppingQuery, ctx: Scoring, likedBrands: string[], stores: string[], colours: string[] = []): Promise<{ rated: Rated[]; messages: string[]; toOpen: string[] }> {
  if (!query.clear || !stores.length) return { rated: [], messages: [], toOpen: [] };
  const looked = await fromCatalog(db, query, stores, colours);
  const waiting = await neverRead(db, query);
  const { pieces, few, heard, unheard, missing, lacks, mentions } = byWords(looked.flatMap((p) => {
    const match = matchFilters(factsOf(p.product), query);
    return match.status === 'excluded' ? [] : [{ ...p, match }];
  }), query);
  const rated = pieces.map((p) => {
    const { product } = p;
    // What the store does not say is not confirmed. An unnamed fabric is in the list of filters already.
    const unsaid = lacks(p).filter((w) => !query.composition.includes(w));
    const match: Match = unsaid.length ? { ...p.match, status: 'possible', unknown: [...p.match.unknown, ...unsaid] } : p.match;
    const plain = hitFrom(product, match);
    const { yours, ...call } = callOf(evaluateProduct(wearable(p.kept), ctx), plain.sizesInStock);
    const hit: SearchHit = { ...plain, ...call };
    const mine = yours.length > 0 ? yours.some((s) => hit.sizesInStock.includes(s)) : inMySize(hit, ctx);
    return { ...p, mine, hit, gone: hit.availability === 'out_of_stock' ? 5 : call.fit?.soldOut ? 3 : 0 };
  });
  // A word that tells kinds apart counts 20, one that only describes counts 2. What nobody can buy goes behind a piece that lacks a description.
  const behind = new Map(rated.map((p) => [p.product.url, missing(p) * 2 + p.gone + beyond(query, p.hit)]));
  const ranked = rankHits(rated.map((p) => p.hit), { likedBrands, behind });
  const hits = oncePerPiece(ranked);

  const byUrl = new Map(rated.map((p) => [p.product.url, p]));
  const opened = new Map<string, number>();
  const toOpen = hits.slice(0, CLOSER_LOOK).filter((h) => {
    const n = opened.get(h.store?.id ?? '') ?? 0;
    if (byUrl.get(h.url)!.opened || n >= MOST_OPENED_PER_STORE || h.availability === 'out_of_stock' || !measured(storeById(h.store?.id ?? ''))) return false;
    opened.set(h.store!.id, n + 1);
    return true;
  }).slice(0, MOST_OPENED).map((h) => h.url);
  const said = few ? hits.filter((h) => mentions(byUrl.get(h.url)!)).length : 0;
  const messages = [
    ...(waiting.length ? [`${list(waiting)} ${waiting.length === 1 ? 'opens' : 'open'} only in a browser window, and ${waiting.length === 1 ? 'its list is' : 'their lists are'} not here yet.`] : []),
    ...(unheard.length && hits.length ? [`No piece mentions ${list(unheard)}${unheard.length === askedWords(query).telling.length ? ', so these are the nearest there are' : ''}.`] : []),
    ...(said ? [`Only ${said} ${said === 1 ? 'piece mentions' : 'pieces mention'} ${heard.join(' or ')}. The others are the nearest there are.`] : []),
  ];
  return { rated: ranked.map((hit) => ({ hit, sizes: byUrl.get(hit.url)!.sizes, mine: byUrl.get(hit.url)!.mine, behind: behind.get(hit.url)! })), messages, toOpen };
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

export async function getSearch(db: Db, id: string, view: View = USUAL_VIEW): Promise<SearchState> {
  const [row] = (await db.query('select * from searches where id = $1', [id])).map((r) => camel<Row>(r));
  const [job] = (await db.query('select * from jobs where id = $1', [id])).map((r) => camel<JobRow>(r));
  if (!row && !job) throw gone('search');
  if (!row) return viewOf(db, await getJob(db, id), null);
  // The job is cleared away after a month. What it found is still here.
  const state: Job = job ? jobView(job) : { id, kind: 'search', status: 'done', message: 'Search finished', code: 'ok', atHome: false, url: null, store: null, productId: null, attempts: 0, retryAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt };
  return viewOf(db, state, row, job && (job.status === 'running' || untaken(job)) ? job.result : null, view);
}

async function viewOf(db: Db, job: Job, row: Row | null, partial: unknown = null, view: View = USUAL_VIEW): Promise<SearchState> {
  if (!row) return { job, understood: { ...searchFilters.parse({}), category: 'tshirt', fitWords: [] }, saved: [], live: [], unverified: [], openAtStore: [], messages: [], ...without(narrow([], view, 'USD')) };
  const [ctx, products, { brands: likedBrands }] = [await scoring(db), await listProducts(db), await getPreferences(db)];
  const plan: SearchPlan = planSearch(row.query, STORE_MANIFESTS, { likedBrands });
  const web: Live = row.live ?? (partial ? await liveFrom(db, row.query, partial, ctx).catch(() => null) : null) ?? { hits: [], unverified: [], messages: [] };
  const known = web.ownOnly ? { rated: [], messages: [] } : await shelf(db, row.query, ctx, likedBrands, plan.ask, picked(view.colours));
  // Something found earlier may have been saved, or deleted, since then.
  const ids = new Map(products.flatMap((p) => (p.canonicalUrl ? [[p.canonicalUrl, p.id] as const] : [])));
  const mine = savedHits(products, row.query, ctx, likedBrands);
  const own = new Set(mine.flatMap((p) => (p.hit.url ? [p.hit.url] : [])));
  const found = withWeb(known.rated, web.hits, row.query, ctx, likedBrands).filter((p) => !own.has(p.hit.url));
  const { hits, ...rest } = narrow([...mine, ...found], view, row.query.currency);
  const savedOnes = new Set(mine.map((p) => p.hit.productId));
  const isSaved = (h: SearchHit) => !!h.productId && savedOnes.has(h.productId);
  return {
    job, understood: understood(row.query), saved: hits.filter(isSaved),
    live: (view.sort === 'best' ? hits.filter((h) => !isSaved(h)) : hits).map((h) => ({ ...h, store: h.store ?? storeOf('', h.url), productId: h.productId ?? ids.get(h.url) ?? null, fit: h.fit ?? null })),
    unverified: web.unverified.map((u) => ({ ...u, store: storeOf('', u.url) })), openAtStore: plan.openAtStore, messages: [...new Set([...requestMessages(row.query), ...plan.messages, ...known.messages, ...web.messages])], ...rest,
  };
}
const without = ({ hits: _hits, ...rest }: ReturnType<typeof narrow>) => rest;
/** Pages that a web search found, put in their place among the pieces from the lists. */
function withWeb(known: Rated[], hits: SearchHit[], query: ShoppingQuery, ctx: Scoring, likedBrands: string[]): Rated[] {
  if (!hits.length) return known;
  const web = hits.map((hit): Rated => ({ hit, sizes: [...new Set(hit.sizesInStock.map(spelled))], mine: inMySize(hit, ctx), behind: missingIn(wordsOf(hit), query) * 2 + (hit.availability === 'out_of_stock' ? 5 : 0) }));
  const all = new Map([...web, ...known].map((p) => [p.hit.url, p]));
  return rankHits([...all.values()].map((p) => p.hit), { likedBrands, behind: new Map([...all].map(([url, p]) => [url, p.behind])) }).map((hit) => ({ ...all.get(hit.url)!, hit }));
}

export const listSearches = async (db: Db): Promise<{ id: string; text: string; createdAt: string }[]> =>
  (await db.query('select id, text, created_at from searches order by seq desc limit 50')).map((r) => camel(r));
/** Forgets the words, what was found, and the work that looked for it. */
export async function forgetSearches(db: Db): Promise<void> {
  await db.query('delete from searches');
  await db.query("delete from jobs where kind = 'search'");
}
