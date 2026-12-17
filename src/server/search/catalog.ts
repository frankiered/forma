import type { CategoryId } from '@/domain/categories';
import { STORE_MANIFESTS, adapterFor } from '@/retailers';
import type { ListedPiece, StoreManifest } from '@/retailers/contract';
import { assemble } from '@/retailers/shared';
import type { Db } from '../db/db';
import type { ParsedProduct } from '../import/types';
import { categoryFrom } from '../import/facts';
import { colourMatches, isDescription, patternOf, type ShoppingQuery } from './query';

/** The shelf that everyone shares: what the stores' own lists said, and when. Written by the page reader through `save_list` and `save_page`. */
export interface CatalogRow { url: string; place: number; words: string; colours: string; price: number | null; currency: string; piece: ListedPiece }

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\d-]+/gu, ' ').trim();
export function toRow(p: ListedPiece, place: number): CatalogRow {
  const colours = [...new Set(p.variants.map((v) => v.colour).filter(Boolean))].join(', ');
  const prices = p.variants.flatMap((v) => (v.price === null ? [] : [v.price]));
  return { url: p.url, place, words: letters([p.title, p.brand, colours, p.composition, p.text].filter(Boolean).join(' ')).slice(0, 1500), colours, price: prices.length ? Math.min(...prices) : null, currency: p.currency, piece: p };
}

interface Stored { url: string; store: string; words: string; piece: ListedPiece; seen_at: string; page: ParsedProduct | null; page_at: string | null }
export interface Known { product: ParsedProduct; words: string; /** Its own page was read, or tried. */ opened: boolean }

/** The picture in the color that was asked for, where the store has one. */
const pictureFor = (p: ListedPiece, q: ShoppingQuery) => p.pictures?.find((x) => q.colours.some((c) => colourMatches(c, x.colour)))?.imageUrl;

/** The list is newer and knows price, stock and the kind of garment. The page knows the measurements. */
function known({ url, store, words, piece: p, seen_at, page, page_at }: Stored, q: ShoppingQuery): Known {
  const imageUrl = pictureFor(p, q);
  const variants = p.variants.map((v) => ({ ...v, currency: p.currency, note: '', url }));
  if (page && page_at) return { product: page_at < seen_at && p.variants.some((v) => v.size) ? { ...page, variants, currency: p.currency, fetchedAt: seen_at, category: p.category, ...(imageUrl ? { imageUrl } : {}) } : { ...page, category: p.category, ...(imageUrl ? { imageUrl } : {}) }, words, opened: true };
  const product = assemble({ retailer: store, url, title: p.title, brand: p.brand, category: p.category, composition: p.composition, currency: p.currency, imageUrl: imageUrl ?? p.imageUrl, fitText: p.text ?? '', variants, fetchedAt: seen_at }, p.text ?? '', [], 'retailer_generic');
  return { product, words, opened: !!page_at };
}

/** So many rows are looked at for one search. */
export const MOST = 400;
/** Everything on the shelf that may fit. Loose on purpose: the exact check follows where unknown and wrong are told apart. */
export async function fromCatalog(db: Db, q: ShoppingQuery, stores: string[]): Promise<Known[]> {
  const rows = await db.query<Stored>(
    `select url, store, words, piece, seen_at, page, page_at from shops.pieces
     where garment = $1 and store = any($2) and seen_at > now() - interval '14 days' and ($3::text is null or colours = '' or colours ~* $3) and ($4::numeric is null or price is null or currency <> $5 or price <= $4)
     order by (select count(*) from unnest($6::text[]) w where position(' ' || w in ' ' || words) > 0) desc, place, store limit ${MOST}`,
    [q.category, stores, q.colours.length ? q.colours.map(patternOf).join('|') : null, q.maxPrice, q.currency, [...askedWords(q).telling, ...askedWords(q).nice]],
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
  const words = q.terms.map((t) => letters(t)).filter(Boolean);
  const telling = [...words.filter((w) => !isDescription(w) || !!categoryFrom(w)), ...q.composition.filter((c) => !COMMON.includes(c)).map(letters)];
  return { telling, nice: [...words.filter((w) => !telling.includes(w)), ...q.fitWords].map((w) => (w === 'heavyweight' ? 'heavy' : w)) };
}
const has = (words: string, w: string) => ` ${words}`.includes(` ${w}`);

/** Puts pieces with more of the words first and leaves out those with none of the telling ones, unless no piece has any. */
export function byWords<T extends { words: string; product: ParsedProduct }>(pieces: T[], q: ShoppingQuery): { pieces: T[]; missing(p: T): number; unheard: string[] } {
  const { telling, nice } = askedWords(q);
  const unnamed = (p: T) => q.colours.length > 0 && !p.product.variants.some((v) => v.colour) && !q.colours.some((c) => colourMatches(c, p.words));
  const missing = (p: T) => (unnamed(p) ? 2 : 0) + telling.filter((w) => !has(p.words, w)).length * 10 + nice.filter((w) => !has(p.words, w)).length;
  const unheard = telling.filter((w) => !pieces.some((p) => has(p.words, w)));
  const useful = telling.length > unheard.length ? pieces.filter((p) => telling.some((w) => has(p.words, w))) : pieces;
  return { pieces: useful, missing, unheard };
}
