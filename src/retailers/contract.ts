import type { CategoryId } from '@/domain/categories';
import type { Availability, ParsedProduct } from '@/server/import/types';
import type { Net } from '@/server/net/problem';
import type { ShoppingQuery } from '@/server/search/query';

/** Raw material for a parser. `page` is the product page, `data` is a public data file, `panel` is one opened size guide. */
export interface PageSource { url: string; text: string; kind: 'page' | 'data' | 'panel' }

/** What a real browser has to do before the size guide is in the page. CSS selectors only. Never cart or checkout. */
export interface BrowserSteps {
  ready: string;
  openPanel: string;
  panel: string;
  /** Switches the panel to centimetres. */
  centimetres?: string;
  /** One button per size, when the panel shows a single size at a time. */
  sizeButtons?: string;
}

export interface Candidate { url: string; title: string }

/** One piece as a store's own list shows it. What the list does not say is left out, and never guessed. */
export interface ListedPiece {
  /** The same address that `canonical` gives. */
  url: string;
  title: string; brand: string;
  category: CategoryId;
  imageUrl: string | null;
  /** One picture for each color, spelled as in `variants`, so that someone who asks for black does not see beige. */
  pictures?: { colour: string; imageUrl: string }[];
  currency: string;
  composition?: string;
  /** Words about the piece, for searching and for the cut and the hem. */
  text?: string;
  /** Without sizes in the list: one entry for each color, or a single one, with an empty size. */
  variants: { colour: string; size: string; length?: string; price: number | null; availability: Availability }[];
}
/** What a store publishes as lists. One or two requests give a whole category, so a search need not open every page. */
export interface StoreLists {
  categories: CategoryId[];
  read(net: Net, category: CategoryId): Promise<ListedPiece[]>;
}

/**
 * One store. Adapters are pure apart from `read`, `lists` and `discover`, which may only use the `net` they are given.
 * They also run on Deno, so no `node:` imports and no DOM.
 */
export interface StoreAdapter {
  id: string;
  label: string;
  matches(url: URL): boolean;
  /** One address per product. Drops tracking and size. Keeps color only when the shop gives each color its own page. */
  canonical(url: URL): string;
  /** Public requests that `parse` needs, in order. Leave out when the shop refuses ordinary requests. */
  read?(net: Net, url: string, options: { light?: boolean; fresh?: boolean }): Promise<PageSource[]>;
  browser?: BrowserSteps;
  parse(sources: PageSource[], url: string, fetchedAt: string): ParsedProduct;
  /** The color and size a shared link points at, when the link says so. */
  chosen?(url: URL, product: ParsedProduct): { colour: string; size: string } | null;
  /** The store's own lists of men's clothes, by garment. */
  lists?: StoreLists;
  /** Product links for a request. Links only: each page is read and checked before it counts as a result. */
  discover?(net: Net, query: ShoppingQuery): Promise<Candidate[]>;
  /** Address that opens this exact color and size at the shop, only when that was seen to work. */
  selectUrl?(url: string, choice: { colour: string; size: string }): string | null;
}

export const CAPABILITIES = ['discovery', 'import', 'sizes', 'availability', 'measurements'] as const;
export type Capability = (typeof CAPABILITIES)[number];
/**
 * verified: seen working on a real page on `checkedAt`. partial: works with a gap named in `note`.
 * blocked: the shop refuses automated reading. unavailable: the shop does not publish this. untested: never seen on a real page.
 */
export type CapabilityStatus = 'verified' | 'partial' | 'blocked' | 'unavailable' | 'untested';
export interface CapabilityRecord { status: CapabilityStatus; note: string; checkedAt: string | null }

export interface StoreManifest {
  id: string; name: string;
  group: 'core' | 'premium' | 'multibrand' | 'everyday' | 'resale';
  worker: string;
  /** Every host that belongs to the store. Subdomains count, lookalikes do not. */
  hosts: string[];
  home: string; country: string; currency: string;
  condition: 'new' | 'used' | 'mixed';
  /** Ways that are permitted, best first. `page` reads the page the person already has open. */
  retrieval: ('http' | 'browser' | 'page')[];
  /** Opens the shop's own search. `{q}` is replaced. Null when no working address is known. */
  searchUrl: string | null;
  capabilities: Record<Capability, CapabilityRecord>;
  notes: string[];
}
