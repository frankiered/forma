import { z } from 'zod';
import { CATEGORY_IDS, type CategoryId } from '@/domain/categories';
import { list } from '@/domain/words';
import { adapterFor, storeById, storeFor } from '@/retailers';
import type { ListedPiece } from '@/retailers/contract';
import { toRow } from '@/server/search/catalog';
import { discover, readCandidates } from '@/server/search/discover';
import type { SearchProvider } from '@/server/search/providers';
import { notMatched } from '@/server/search/rank';
import { FetchProblem, type FetchResult, type Net } from '@/server/net/problem';
import type { PageResult, SearchJobResult, SearchWork } from '@/server/services/ports';
import type { Catalog } from './jobs';
import { describePage, readPage } from './read';

const PARTS_AT_ONCE = 6;
/** The platform allows 30 calls from one function to another in a minute. Two are left for a worker that has to be asked again. */
const MOST_PARTS = 28;
const PAGES_AT_ONCE = 3;
const MOST_PAGES = 8;

/** One small piece of work. Each gets a request of its own, because the platform gives a request 2 s of processor time and 256 MB. */
export type Part = { list: { store: string; garment: CategoryId } } | { pages: string[] } | { words: NonNullable<SearchWork['words']> };
/** `about` says in a few words what a store sent when nothing could be read. It is for the person who looks after Forma. */
export type PartResult = SearchJobResult & { kept: number; about?: string };
const nothing = (): PartResult => ({ products: [], unverified: [], messages: [], kept: 0 });

const word = (max: number) => z.string().transform((s) => s.slice(0, max));
const listed = z.object({
  url: z.url({ protocol: /^https$/ }).max(2000), title: word(200).refine((t) => !!t.trim()), brand: word(80), category: z.enum(CATEGORY_IDS), imageUrl: z.url({ protocol: /^https$/ }).max(2000).nullable().catch(null), currency: z.string().regex(/^([A-Z]{3})?$/).catch(''),
  pictures: z.array(z.object({ colour: word(80), imageUrl: z.url({ protocol: /^https$/ }).max(2000) })).max(30).optional().catch(undefined), composition: word(400).optional(), text: word(600).optional(),
  variants: z.array(z.object({ colour: word(80), size: word(20), length: word(20).optional(), price: z.number().positive().max(1_000_000).nullable(), availability: z.enum(['in_stock', 'out_of_stock', 'unknown']) })).max(200),
});
/** Pages are written by strangers. A piece that makes no sense, or that points away from its store, is dropped and the others stay. */
export const checked = (store: string, garment: CategoryId, pieces: ListedPiece[]): ListedPiece[] =>
  pieces.slice(0, 300).flatMap((p) => {
    const r = listed.safeParse(p);
    return r.success && r.data.category === garment && storeFor(new URL(r.data.url))?.id === store ? [r.data] : [];
  });

async function readList(store: string, garment: CategoryId, net: Net, catalog: Catalog): Promise<PartResult> {
  const out = nothing();
  const home = storeById(store)?.home;
  const lists = home ? adapterFor(new URL(home)).lists : undefined;
  if (!lists?.categories.includes(garment)) return out;
  let last: FetchResult | undefined;
  let partly = '';
  const missed = (why: string) => { partly ||= why; };
  const watched: Net = {
    get: async (url, options) => {
      try {
        return (last = await net.get(url, options));
      } catch (error) {
        // A collection that is gone holds nothing any more. One that did not answer may still hold all it had.
        if (!(error instanceof FetchProblem && error.code === 'not_found')) missed(error instanceof FetchProblem ? error.message : 'A part of the list could not be read.');
        throw error;
      }
    },
  };
  // Written down first. If the list is too heavy and the platform stops this worker, the store is left in peace for an hour like after any other failure.
  await catalog.saveList(store, garment, null, 'Reading this list was cut off.');
  try {
    const pieces = checked(store, garment, await lists.read(watched, garment, missed));
    out.kept = await catalog.saveList(store, garment, pieces.map(toRow), partly);
    if (!pieces.length && last) out.about = describePage(last).about;
  } catch (error) {
    const reason = error instanceof FetchProblem ? error.message : 'The list could not be understood.';
    await catalog.saveList(store, garment, null, reason);
    out.messages.push(reason);
  }
  return out;
}

/** Whole products from their own pages. They are kept for everyone, so the next search knows how they fit. */
async function readPages(urls: string[], net: Net, catalog: Catalog): Promise<PartResult> {
  const out = nothing();
  for (const url of urls) {
    if (!storeFor(new URL(url))) continue;
    const r = await readPage(net, url, {});
    const product: PageResult['product'] | null = r.ok ? { ...r.result.product, evidence: [], rejected: [] } : null;
    await catalog.savePage(url, product);
    if (product) out.kept++;
  }
  return out;
}

/** Links from a web search service, read a few at a time. Off unless somebody has set one up. */
async function searchWeb({ query, domains }: NonNullable<SearchWork['words']>, net: Net, providers: SearchProvider[], signal: AbortSignal): Promise<PartResult> {
  const links = await discover(query, domains, { net, providers, signal });
  const out: PartResult = { ...nothing(), messages: links.messages };
  const waiting = links.candidates.slice(0, MOST_PAGES);
  let dropped = 0;
  const work = async (): Promise<void> => {
    for (let c = waiting.shift(); c && !signal.aborted; c = waiting.shift()) {
      const r = await readCandidates(query, [c], { net, signal, limit: 1, light: false });
      for (const p of r.products) if (!out.products.some((x) => x.url === p.url)) out.products.push(p);
      out.unverified.push(...r.unverified);
      if (r.messages.includes(notMatched(1))) dropped++;
    }
  };
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, work));
  if (dropped) out.messages.push(notMatched(dropped));
  return out;
}

export const doPart = (part: Part, o: { net: Net; catalog: Catalog; providers: SearchProvider[]; signal: AbortSignal }): Promise<PartResult> =>
  'list' in part ? readList(part.list.store, part.list.garment, o.net, o.catalog) : 'pages' in part ? readPages(part.pages, o.net, o.catalog) : searchWeb(part.words, o.net, o.providers, o.signal);

const nameOf = (id: string): string => storeById(id)?.name ?? id;
/** Pages of one store go together, so that no two requests visit it at the same time. */
function byStore(urls: string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const url of urls) {
    const id = URL.canParse(url) ? storeFor(new URL(url))?.id : undefined;
    if (id) groups.set(id, [...(groups.get(id) ?? []), url]);
  }
  return [...groups.values()];
}

/** Does the parts a few at a time and says after each one how far it is. A part that breaks costs only its own results. The API matches, scores and orders everything. */
export async function search(work: SearchWork, o: { signal: AbortSignal; part(p: Part): Promise<PartResult>; found(soFar: SearchJobResult, message: string): Promise<void> }): Promise<SearchJobResult> {
  const out: SearchJobResult = { products: [], unverified: [], messages: [] };
  const silent: string[] = [];
  // Where a list is read anyway, the store's single pages wait for a later search.
  const pages = byStore(work.pages).filter((urls) => !work.lists.includes(storeFor(new URL(urls[0]!))!.id));
  const waiting: Part[] = [...work.lists.map((store) => ({ list: { store, garment: work.garment } })), ...pages.map((urls) => ({ pages: urls })), ...(work.words ? [{ words: work.words }] : [])].slice(0, MOST_PARTS);
  let stores = 0;

  async function next(): Promise<void> {
    for (let p = waiting.shift(); p && !o.signal.aborted; p = waiting.shift()) {
      try {
        const r = await o.part(p);
        out.products.push(...r.products);
        out.unverified.push(...r.unverified);
        if ('list' in p && r.messages.length) silent.push(nameOf(p.list.store));
        else out.messages.push(...r.messages);
      } catch {
        if (o.signal.aborted) return;
        if ('list' in p) silent.push(nameOf(p.list.store));
        else if ('words' in p) out.messages.push('The web search did not work this time.');
      }
      if ('list' in p) stores++;
      await o.found(out, stores < work.lists.length ? `Looked at ${stores} of ${work.lists.length} stores` : 'Looking closer at the best pieces');
    }
  }
  await Promise.all(Array.from({ length: PARTS_AT_ONCE }, next));
  if (silent.length) out.messages.push(`${list(silent.sort())} could not be read this time. What was known before is still shown.`);
  return out;
}
