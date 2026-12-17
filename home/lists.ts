import type { CategoryId } from '@/domain/categories';
import { adapterFor, storeById } from '@/retailers';
import type { ListedPiece } from '@/retailers/contract';
import { toRow } from '@/server/search/catalog';
import { MOST_AT_HOME, checked } from '@/server/search/listed';
import type { Catalog } from '../supabase/functions/retrieve/jobs';
import { pauseFor, type Pauses } from './pauses';
import { Refused, type ShopWindow } from './window';

const GONE = 'That page is gone.';
/** A list is read once a day. Two hours are left, so that a round at about the same time each day never finds it too young. */
const FRESH_HOURS = 22;

export interface ListWork {
  stores: string[]; garments: readonly CategoryId[];
  shop: Pick<ShopWindow, 'section'>; catalog: Pick<Catalog, 'saveList' | 'recent'>; pauses: Pauses;
  say(text: string): void;
  /** The quiet time between two pages. */
  rest(): Promise<void>;
}
/** Reads the sections of each store, one page after the other, and puts them on the shelf that everyone shares. */
export async function readLists({ stores, garments, shop, catalog, pauses, say, rest }: ListWork): Promise<void> {
  let first = true;
  for (const garment of garments) {
    const recent = await catalog.recent(garment, FRESH_HOURS);
    for (const store of stores) {
      const home = storeById(store)?.home;
      const lists = home ? adapterFor(new URL(home)).windowLists : undefined;
      const sections = lists?.sections[garment] ?? [];
      if (!lists || !sections.length || recent.includes(store) || pauses.until(store)) continue;
      const found = new Map<string, ListedPiece>();
      let trouble = '';
      let refused = false;
      for (const url of sections) {
        if (!first) await rest();
        first = false;
        try {
          const before = found.size;
          const pieces = lists.read(await shop.section(url, lists), garment);
          for (const p of pieces) if (!found.has(p.url)) found.set(p.url, p);
          say(`${storeById(store)!.name}, ${new URL(url).pathname.split('/').at(-1)}: ${pieces.length} pieces, ${found.size - before} new.`);
        } catch (error) {
          // What a browser says can hold addresses, so only words written here are kept.
          const why = error instanceof Error && /^(The (page|shop)|That page|[^:/]{1,60} (asked|asks|did not))/.test(error.message) ? error.message : 'A section could not be opened.';
          say(`${storeById(store)!.name}, ${new URL(url).pathname.split('/').at(-1)}: ${why}`);
          // A section that the shop took away holds nothing any more. One that did not load may still hold all it had.
          if (why !== GONE) trouble ||= why;
          if (!(error instanceof Refused)) continue;
          refused = true;
          pauseFor(pauses, store, error.retryAfterSeconds);
          break;
        }
      }
      const pieces = checked(store, garment, [...found.values()], MOST_AT_HOME);
      if (found.size > MOST_AT_HOME) trouble ||= `Only the first ${MOST_AT_HOME} pieces are kept.`;
      const kept = await catalog.saveList(store, garment, pieces.length ? pieces.map(toRow) : null, trouble || (pieces.length ? '' : 'The sections held nothing of this kind.'));
      say(`${storeById(store)!.name}, ${garment}: ${kept} pieces.${trouble ? ` ${trouble}` : ''}`);
      if (refused) say(`${storeById(store)!.name} is left alone for a day.`);
    }
  }
}
