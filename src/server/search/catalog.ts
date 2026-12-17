import type { CategoryId } from '@/domain/categories';
import { STORE_MANIFESTS, adapterFor } from '@/retailers';
import type { ListedPiece, StoreManifest } from '@/retailers/contract';
import { assemble } from '@/retailers/shared';
import type { Db } from '../db/db';
import type { ParsedProduct } from '../import/types';
import { parseChart } from '../import/chart';
import { garmentIn, plain } from '../import/facts';
import { colourMatches, isDescription, type ShoppingQuery } from './query';
import { readSize } from './size';

/** The shelf that everyone shares: what the stores' own lists said, and when. Written by the page reader through `save_list` and `save_page`. */
export interface CatalogRow { url: string; place: number; words: string; colours: string; price: number | null; currency: string; piece: ListedPiece }

/** `Button-Down` and `button down` are the same words. */
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
export function toRow(p: ListedPiece, place: number): CatalogRow {
  const colours = [...new Set(p.variants.map((v) => v.colour).filter(Boolean))].join(', ');
  const prices = p.variants.flatMap((v) => (v.price === null ? [] : [v.price]));
  return { url: p.url, place, words: letters([p.title, p.brand, colours, p.composition, p.text].filter(Boolean).join(' ')).slice(0, 1500), colours, price: prices.length ? Math.min(...prices) : null, currency: p.currency, piece: p };
}

interface Stored { url: string; store: string; words: string; piece: ListedPiece; seen_at: string; page: ParsedProduct | null; page_at: string | null }
export interface Known { product: ParsedProduct; /** The same piece as it stays in memory, whatever picture is shown. What is worked out about it can be kept beside it. */ kept: ParsedProduct; words: string; /** Its own page was read, or tried. */ opened: boolean }

/** The picture in the color that was asked for, where the store has one. */
const pictureFor = (p: ListedPiece, colours: string[]) => (colours.length ? p.pictures?.find((x) => colours.some((c) => colourMatches(c, x.colour)))?.imageUrl : undefined);

const DAY = 86_400_000;
const daysSince = (moment: string) => (Date.now() - Date.parse(moment)) / DAY;
/** A page that gave nothing is tried again the next day. A good one is read again after two weeks, in case the numbers changed. */
const [NOTHING_DAYS, PAGE_DAYS] = [1, 14];
/** So long is stock by size believed when the store's list does not repeat it. */
const STOCK_DAYS = 2;

/** The page with what the newer list says about price and stock. Where the list has no sizes, it still knows the price and which color is gone. */
function renewed(page: ParsedProduct, page_at: string, p: ListedPiece, seen_at: string, url: string): ParsedProduct {
  if (Date.parse(page_at) >= Date.parse(seen_at)) return page;
  if (p.variants.some((v) => v.size)) return { ...page, variants: p.variants.map((v) => ({ ...v, currency: p.currency, note: '', url })), currency: p.currency, fetchedAt: seen_at };
  const old = daysSince(page_at) > STOCK_DAYS;
  const prices = [...new Set(p.variants.map((v) => v.price))];
  const variants = page.variants.map((v) => {
    const now = p.variants.find((x) => x.colour.toLowerCase() === v.colour.toLowerCase()) ?? (p.variants.length === 1 ? p.variants[0] : undefined);
    const price = now ? now.price : prices.length === 1 ? prices[0]! : null;
    return { ...v, ...(price !== null ? { price, currency: p.currency } : old ? { price: null } : {}), availability: now?.availability === 'out_of_stock' ? 'out_of_stock' as const : old ? 'unknown' as const : v.availability };
  });
  return { ...page, variants, fetchedAt: old ? seen_at : page_at };
}

/** One spelling for all stores: `Medium` is M, `XXL` is 2XL, and `W32 L30` counts as 32. */
export const spelled = (size: string): string => { const s = readSize(size); return [s.system, s.size].filter(Boolean).join(' '); };
export const sizesOffered = (p: Pick<ParsedProduct, 'variants'>): string[] => [...new Set(p.variants.filter((v) => v.availability !== 'out_of_stock' && v.size).map((v) => spelled(v.size)))];

/** The list is newer and knows price, stock and the kind of garment. The page knows the measurements. */
export function known({ url, store, piece: p, seen_at, page, page_at }: Stored): ParsedProduct {
  const condition = p.condition ? { condition: p.condition } : {};
  const charts = p.chart ? [parseChart(p.chart.rows, { category: p.category, context: p.chart.about, knownSizes: [...new Set(p.variants.map((v) => v.size).filter(Boolean))], reliability: 'retailer_product' })] : [];
  if (page && page_at) return { ...renewed(page, page_at, p, seen_at, url), category: p.category, ...(page.measurements.length ? {} : { measurements: charts.flatMap((c) => c.measurements) }), ...condition };
  const variants = p.variants.map((v) => ({ ...v, currency: p.currency, note: '', url }));
  return { ...assemble({ retailer: store, url, title: p.title, brand: p.brand, category: p.category, composition: p.composition, currency: p.currency, imageUrl: p.imageUrl, fitText: p.text ?? '', variants, fetchedAt: seen_at }, p.text ?? '', charts, 'retailer_generic'), ...condition };
}

interface OnShelf extends Omit<Known, 'kept'> { piece: ListedPiece; store: string; colours: string; price: number | null; currency: string; names: string; sizes: string[] }
/** Shop data only, the same for everyone, so it may stay in memory between two requests. `version` changes with every write. */
const shelves = new Map<CategoryId, { version: string; until: number; pieces: OnShelf[] }>();
const KEEP_MS = 10 * 60_000;
/** Reading and preparing two thousand pieces takes much longer than asking whether any of them changed. The question is put by the person, so whoever may not read the shelf gets none. */
async function shelfOf(db: Db, garment: CategoryId): Promise<OnShelf[]> {
  const version = (await db.query<{ v: string }>("select count(*) || ':' || coalesce(max(xmin::text::bigint), 0) as v from shops.pieces where garment = $1", [garment]))[0]!.v;
  const kept = shelves.get(garment);
  if (kept && kept.version === version && kept.until > Date.now()) return kept.pieces;
  const rows = version.startsWith('0:') ? [] : await db.query<Stored & { colours: string; price: string | number | null; currency: string }>(
    "select url, store, words, colours, price, currency, piece, seen_at, page, page_at from shops.pieces where garment = $1 and seen_at > now() - interval '14 days' order by place, store, url", [garment]);
  const pieces = rows.map((r) => {
    const product = known(r);
    return {
      product, words: r.words, opened: !!r.page_at && daysSince(r.page_at) < (r.page ? PAGE_DAYS : NOTHING_DAYS),
      piece: r.piece, store: r.store, colours: r.colours, price: r.price === null ? null : Number(r.price), currency: r.currency, names: `${r.piece.brand} ${r.piece.title}`.toLowerCase(), sizes: sizesOffered(product),
    };
  });
  shelves.set(garment, { version, until: Date.now() + KEEP_MS, pieces });
  return pieces;
}

/** Everything on the shelf that may fit. Loose on purpose: the exact check follows where unknown and wrong are told apart. */
export async function fromCatalog(db: Db, q: ShoppingQuery, stores: string[], colours: string[] = []): Promise<(Known & { sizes: string[] })[]> {
  const asked = new Set(stores);
  const brands = q.brands.map((b) => b.toLowerCase());
  const wanted = colours.length ? colours : q.colours;
  return (await shelfOf(db, q.category)).filter((p) => asked.has(p.store)
    && (!q.colours.length || !p.colours || q.colours.some((c) => colourMatches(c, p.colours)))
    && (q.maxPrice === null || p.price === null || p.currency !== q.currency || p.price <= q.maxPrice)
    && (!brands.length || !p.piece.brand || brands.some((b) => p.names.includes(b))))
    .map(({ product, words, opened, sizes, piece }) => {
      const imageUrl = pictureFor(piece, wanted);
      return { product: imageUrl ? { ...product, imageUrl } : product, kept: product, words, opened, sizes };
    });
}
/** One piece by its address, for a store whose pages the server may not open. `whole` says that the list had sizes, so that the page has little to add. */
export async function pieceAt(db: Db, url: string): Promise<{ product: ParsedProduct; whole: boolean } | null> {
  const [row] = await db.query<Stored>("select url, store, words, piece, seen_at, page, page_at from shops.pieces where url = $1 and seen_at > now() - interval '14 days'", [url]);
  if (!row) return null;
  const product = known(row);
  return { product, whole: product.variants.some((v) => v.size) && (product.measurements.length > 0 || !!row.page) };
}

/**
 * Stores that say how a piece measures only on its own page, so the daily round goes on to these pages. A store stands here when its pages were
 * seen to have garment numbers that its lists lack, and when it lets an ordinary request in.
 */
export const PAGES_SAY_MORE = ['marrkt', 'shopbop', 'endclothing', 'buckmason', 'sunspel', 'nn07', 'lucafaloni', 'everlane', 'ragandbone'];

const FRESH_HOURS = 30;
const LEAVE_IN_PEACE_MINUTES = 60;
/** Lists that were never read, or too long ago. A store that just failed is not asked again at once. */
export async function dueLists(db: Db, garment: CategoryId, asked: string[]): Promise<string[]> {
  const readable = storesWithLists(garment);
  const stores = asked.filter((s) => readable.includes(s));
  const rows = await db.query<{ store: string }>(
    `select s as store from unnest($2::text[]) with ordinality as x(s, n) left join shops.lists l on l.store = s and l.garment = $1
     where coalesce(l.read_at < now() - make_interval(hours => ${FRESH_HOURS}), true) and coalesce(l.tried_at < now() - make_interval(mins => ${LEAVE_IN_PEACE_MINUTES}), true) order by n`, [garment, stores]);
  return rows.map((r) => r.store);
}

const readerFor = (m: StoreManifest) => adapterFor(new URL(m.home));
/** Whether a store publishes a list of this garment that the server may read. */
const serverReads = (m: StoreManifest, garment: CategoryId): boolean => !!readerFor(m).lists?.categories.includes(garment);
/** Whether its list is read in a browser window at home. The server never goes there. */
export const windowReads = (m: StoreManifest, garment: CategoryId): boolean => !!readerFor(m).windowLists?.sections[garment]?.length;
/** Whether the shelf can hold this garment of a store. */
export const listsGarment = (m: StoreManifest, garment: CategoryId): boolean => serverReads(m, garment) || windowReads(m, garment);
export const storesWithLists = (garment: CategoryId): string[] => STORE_MANIFESTS.filter((m) => serverReads(m, garment)).map((m) => m.id);

/** Fabrics that many stores do not bother to name. */
const COMMON = ['cotton', 'polyester', 'elastane', 'viscose'];
/**
 * The words that set pieces apart. "Leather" or "chino" tells one kind from another, so a piece without it is not what was asked for.
 * "Heavyweight" or "slim" is often true without being said, so it only moves a piece up. A rare fabric such as cashmere is told, a common one such as cotton often is not.
 */
export function askedWords(q: ShoppingQuery): { telling: string[]; nice: string[] } {
  const telling = [...q.terms.filter((w) => !isDescription(w) || !!garmentIn(w)), ...q.composition.filter((c) => !COMMON.includes(c))];
  const nice = [...q.terms.filter((w) => !telling.includes(w)), ...q.fitWords].map((w) => (w === 'heavyweight' ? 'heavy' : w));
  const clean = (words: string[]) => [...new Set(words.map(letters))].filter(Boolean);
  return { telling: clean(telling), nice: clean(nice) };
}
const has = (words: string, w: string) => ` ${words}`.includes(` ${w}`);

/** How much of the request a piece does not mention. A word that tells kinds apart weighs ten times as much as one that only describes. */
export function missingIn(words: string, q: ShoppingQuery): number {
  const { telling, nice } = askedWords(q);
  return telling.filter((w) => !has(words, w)).length * 10 + nice.filter((w) => !has(words, w)).length;
}
/** With fewer pieces than this, the nearest others are shown behind them. */
const PLENTY = 12;

/** Leaves out the pieces with none of the telling words when plenty have one. `unheard` are words that no piece has, `lacks` the others that this one has not. */
export function byWords<T extends { words: string; product: ParsedProduct }>(pieces: T[], q: ShoppingQuery): { pieces: T[]; few: boolean; heard: string[]; unheard: string[]; missing(p: T): number; lacks(p: T): string[]; mentions(p: T): boolean } {
  const { telling } = askedWords(q);
  const heard = telling.filter((w) => pieces.some((p) => has(p.words, w)));
  const unnamed = (p: T) => q.colours.length > 0 && !p.product.variants.some((v) => v.colour) && !q.colours.some((c) => colourMatches(c, p.words));
  const mentions = (p: T) => heard.some((w) => has(p.words, w));
  const those = heard.length ? pieces.filter(mentions) : pieces;
  const few = those.length < PLENTY && those.length < pieces.length;
  return {
    pieces: few ? pieces : those, few, heard, unheard: telling.filter((w) => !heard.includes(w)), mentions,
    missing: (p) => (unnamed(p) ? 2 : 0) + missingIn(p.words, q), lacks: (p) => heard.filter((w) => !has(p.words, w)),
  };
}
/** A page found elsewhere has no line in the catalog, so its own words count. */
export const wordsOf = (p: { title: string; brand: string; composition: string }): string => letters(plain(`${p.title} ${p.brand} ${p.composition}`, 600));
