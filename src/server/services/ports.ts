import type { z } from 'zod';
import type { aiProvider, handoffPreview, searchFilters, SearchHit } from '@/contract/v1';
import type { CategoryId } from '@/domain/categories';
import type { HemType } from '@/engine/types';
import type { StoreManifest } from '@/retailers/contract';
import type { ParsedProduct, ParsedVariant } from '../import/types';
import type { Match, ProductFacts } from '../search/filters';
import type { FilterInput, ShoppingQuery } from '../search/query';

/**
 * What the services need from the research code in src/server/{search,matching,ai}: small pure functions, described in the README
 * of each folder. The services import the real ones, and the research tests hold them to these shapes.
 */
export interface SearchPlan { ask: string[]; openAtStore: { store: { id: string; name: string }; url: string }[]; domains: string[]; messages: string[] }
export interface SearchPort {
  readEntry(text: string): { kind: 'url'; url: string } | { kind: 'request'; query: ShoppingQuery };
  withFilters(query: ShoppingQuery, filters: FilterInput, saved?: { maxPrice: number | null; currency: string }): ShoppingQuery;
  understood(query: ShoppingQuery): z.infer<typeof searchFilters> & { category: CategoryId; fitWords: string[] };
  requestMessages(query: ShoppingQuery): string[];
  matchFilters(product: ProductFacts, query: ShoppingQuery): Match;
  planSearch(query: ShoppingQuery, stores: StoreManifest[], options: { likedBrands: string[] }): SearchPlan;
  hitFrom(product: ParsedProduct, match: Match): SearchHit;
  rankHits(hits: SearchHit[], options: { likedBrands: string[] }): SearchHit[];
}

/** A product as the matching code sees it. */
export type Listing = ParsedProduct & { id: string };
export interface SharedMeasurement { size: string; field: string; cm: number; originalValue: number; originalUnit: 'cm' | 'in'; method: ParsedProduct['measurements'][number]['method']; landmark: ParsedProduct['measurements'][number]['landmark']; reliability: ParsedProduct['measurements'][number]['reliability']; excerpt: string; sourceUrl: string; store: string }
export interface MatchingPort {
  shareMeasurements(from: Listing, to: Listing): {
    copied: SharedMeasurement[];
    /** From a used piece of the same garment. Shown, never scored. */
    supporting: SharedMeasurement[];
    conflicts: { size: string; field: string; values: Pick<SharedMeasurement, 'cm' | 'originalValue' | 'originalUnit' | 'sourceUrl' | 'store'>[] }[];
  };
}

export interface HandoffProduct { url: string | null; title: string; brand: string; category: CategoryId; styleCode: string; composition: string; hemType: HemType; colours: string[]; sizes: string[] }
export interface AnswerProduct extends HandoffProduct { id: string; measurements: { size: string; field: string; cm: number }[] }
/** One thing from a chat that passed every check. A measurement has a size and centimeters. Everything else is evidence in words. */
export interface AcceptableClaim { key: string; productId: string; field: string; size: string | null; value: string; cm: number | null; originalValue: number | null; originalUnit: 'cm' | 'in' | null; sourceUrl: string; quote: string }
export interface AiPort {
  listProviders(): z.infer<typeof aiProvider>[];
  writeHandoff(products: HandoffProduct[], question: string, provider: 'anthropic' | 'openai'): { prompt: string; openUrl: string; leftOut: string[] };
  readAnswer(text: string, products: AnswerProduct[]): { preview: Omit<z.infer<typeof handoffPreview>, 'handoffId'> };
  acceptClaims(text: string, products: AnswerProduct[], keys: string[]): AcceptableClaim[];
}

/** What the page reader has to do for a search. It gets the garment, the stores and public addresses. The words go along only for a web search service, when one is set up. */
export interface SearchWork { garment: CategoryId; lists: string[]; pages: string[]; words?: { query: ShoppingQuery; domains: string[] } }
/** What a finished job carries. `complete_job` takes one of these. */
export interface PageResult { product: ParsedProduct; chosen: { colour: string; size: string } | null }
export interface SearchJobResult { products: ParsedProduct[]; unverified: { url: string; title: string; reason: string }[]; messages: string[] }
export type { ParsedVariant };
