import type { CategoryId } from '@/domain/categories';
import { STORE_MANIFESTS, adapterFor } from '@/retailers';
import type { ListedPiece, StoreManifest } from '@/retailers/contract';
import { assemble } from '@/retailers/shared';
import type { Db } from '../db/db';
import type { ParsedProduct } from '../import/types';
import { garmentIn, plain } from '../import/facts';
import { colourMatches, isDescription, patternOf, type ShoppingQuery } from './query';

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
export interface Known { product: ParsedProduct; words: string; /** Its own page was read, or tried. */ opened: boolean }

/** The picture in the color that was asked for, where the store has one. */
const pictureFor = (p: ListedPiece, q: ShoppingQuery) => p.pictures?.find((x) => q.colours.some((c) => colourMatches(c, x.colour)))?.imageUrl;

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

/** The list is newer and knows price, stock and the kind of garment. The page knows the measurements. */
function known({ url, store, words, piece: p, seen_at, page, page_at }: Stored, q: ShoppingQuery): Known {
  const imageUrl = pictureFor(p, q);
  const opened = !!page_at && daysSince(page_at) < (page ? PAGE_DAYS : NOTHING_DAYS);
  if (page && page_at) return { product: { ...renewed(page, page_at, p, seen_at, url), category: p.category, ...(imageUrl ? { imageUrl } : {}) }, words, opened };
  const variants = p.variants.map((v) => ({ ...v, currency: p.currency, note: '', url }));
  const product = assemble({ retailer: store, url, title: p.title, brand: p.brand, category: p.category, composition: p.composition, currency: p.currency, imageUrl: imageUrl ?? p.imageUrl, fitText: p.text ?? '', variants, fetchedAt: seen_at }, p.text ?? '', [], 'retailer_generic');
  return { product, words, opened };
}

/** So many rows are looked at for one search. */
export const MOST = 400;
/** Everything on the shelf that may fit. Loose on purpose: the exact check follows where unknown and wrong are told apart. */
export async function fromCatalog(db: Db, q: ShoppingQuery, stores: string[]): Promise<Known[]> {
  const rows = await db.query<Stored>(
    `select url, store, words, piece, seen_at, page, page_at from shops.pieces
     where garment = $1 and store = any($2) and seen_at > now() - interval '14 days' and ($3::text is null or colours = '' or colours ~* $3) and ($4::numeric is null or price is null or currency <> $5 or price <= $4)
       and (cardinality($7::text[]) = 0 or coalesce(piece->>'brand', '') = '' or exists (select from unnest($7::text[]) b where position(b in lower((piece->>'brand') || ' ' || (piece->>'title'))) > 0))
     order by (select count(*) from unnest($6::text[]) w where position(' ' || w in ' ' || words) > 0) desc, place, store limit ${MOST}`,
    [q.category, stores, q.colours.length ? q.colours.map(patternOf).join('|') : null, q.maxPrice, q.currency, [...askedWords(q).telling, ...askedWords(q).nice], q.brands.map((b) => b.toLowerCase())],
  );
  return rows.map((r) => known(r, q));
}

const FRESH_HOURS = 30;
const LEAVE_IN_PEACE_MINUTES = 60;
/** Lists that were never read, or too long ago. A store that just failed is not asked again at once. */
export async function dueLists(db: Db, garment: CategoryId, stores: string[]): Promise<string[]> {
  const rows = await db.query<{ store: string }>(
    `select s as store from unnest($2::text[]) with ordinality as x(s, n) left join shops.lists l on l.store = s and l.garment = $1
     where coalesce(l.read_at < now() - make_interval(hours => ${FRESH_HOURS}), true) and coalesce(l.tried_at < now() - make_interval(mins => ${LEAVE_IN_PEACE_MINUTES}), true) order by n`, [garment, stores]);
  return rows.map((r) => r.store);
}

/** Whether a store publishes a list of this garment that may be read. */
export const listsGarment = (m: StoreManifest, garment: CategoryId): boolean => !!adapterFor(new URL(m.home)).lists?.categories.includes(garment);
export const storesWithLists = (garment: CategoryId): string[] => STORE_MANIFESTS.filter((m) => listsGarment(m, garment)).map((m) => m.id);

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
