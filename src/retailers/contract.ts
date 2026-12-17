import type { CategoryId } from '@/domain/categories';
import type { Availability, ParsedProduct } from '@/server/import/types';
import type { Net } from '@/server/net/problem';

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
  /** Only where the list says so. Otherwise what the store sells counts, and a store that sells both leaves it unknown. */
  condition?: 'new' | 'used';
  composition?: string;
  /** Words about the piece, for searching and for the cut and the hem. */
  text?: string;
  /** The garment's own numbers for each size, for the few stores whose list has them. The first row names the columns, and `about` is what the store says about how it measures. */
  chart?: { rows: string[][]; about: string };
  /** Without sizes in the list: one entry for each color, or a single one, with an empty size. */
  variants: { colour: string; size: string; length?: string; price: number | null; availability: Availability }[];
}
/** What a store publishes as lists. One or two requests give a whole category, so a search need not open every page. */
export interface StoreLists {
  categories: CategoryId[];
  /** `missed` says that a part could not be read, so that nothing is taken off the shelf for it. What `net` refuses is noticed without it. */
  read(net: Net, category: CategoryId, missed?: (why: string) => void): Promise<ListedPiece[]>;
}

/** What one section of a store had loaded while it was open in an ordinary browser window. */
export interface SectionSeen { url: string; html: string; answers: { url: string; text: string }[] }
/**
 * For a store that shows its lists to a person's browser and not to a server. The reader at home (`home/`) opens each section in a window
 * that anyone can see, scrolls through it, and hands over what the page itself loaded. Nothing more is asked of the store.
 */
export interface WindowLists {
  /** The store's own section pages for each garment. */
  sections: Partial<Record<CategoryId, string[]>>;
  /** Which of the page's own answers hold its pieces. */
  holds(url: URL): boolean;
  /** The list itself, for a store that writes some of its lists into the page. Null where the page loads it afterwards. */
  inPage?(html: string): object | null;
  /** Throws when a section did not hold what it should. */
  read(seen: SectionSeen, category: CategoryId): ListedPiece[];
}

/**
 * One store. Adapters are pure apart from `read` and `lists`, which may only use the `net` they are given.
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
  /** The same for a store that only opens in a real browser. Its record has to allow `browser`. */
  windowLists?: WindowLists;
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
