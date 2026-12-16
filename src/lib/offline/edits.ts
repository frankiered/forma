import { ApiError, type createClient } from '@/contract/client';
import type { SavedItem } from '@/contract/v1';

export type Call = ReturnType<typeof createClient>;
/** One wish, made with or without a connection. `key` is its idempotency key, so sending it twice does it once. */
export interface Edit {
  key: string; at: number; kind: 'save' | 'unsave' | 'note';
  item: SavedItem; note?: string;
  /** The newer record, when someone changed it first. */
  current?: SavedItem;
  refused?: string;
}
export interface ShownSaved extends SavedItem { waiting?: boolean; conflict?: { mine: string; current: SavedItem }; refused?: string }

const same = (a: SavedItem, b: SavedItem) => a.product.id === b.product.id && a.size === b.size && a.colour === b.colour;

/** Adds a wish and drops the ones it cancels. */
export function addEdit(queue: Edit[], edit: Edit): Edit[] {
  const local = queue.find((e) => e.kind === 'save' && e.key === edit.item.id);
  if (edit.kind === 'unsave') {
    const rest = queue.filter((e) => e !== local && !(e.kind === 'note' && e.item.id === edit.item.id));
    return local ? rest : [...rest, edit];
  }
  if (edit.kind === 'note') {
    // The piece itself has not been sent yet, so the note simply travels with it.
    if (local) return queue.map((e) => (e === local ? { ...e, key: edit.key, item: { ...e.item, id: edit.key, note: edit.note ?? '' } } : e));
    return [...queue.filter((e) => !(e.kind === 'note' && e.item.id === edit.item.id)), edit];
  }
  const undone = queue.find((e) => e.kind === 'unsave' && same(e.item, edit.item));
  return undone ? queue.filter((e) => e !== undone) : [...queue, edit];
}

/** The saved list as it will be once everything is sent. */
export function overlay(items: SavedItem[], queue: Edit[]): ShownSaved[] {
  const gone = new Set(queue.filter((e) => e.kind === 'unsave' && !e.refused).map((e) => e.item.id));
  const notes = new Map(queue.filter((e) => e.kind === 'note').map((e) => [e.item.id, e]));
  const added = queue.filter((e) => e.kind === 'save' && !items.some((i) => same(i, e.item)));
  return [
    ...added.map((e): ShownSaved => ({ ...e.item, id: e.key, waiting: !e.refused, refused: e.refused })).reverse(),
    ...items.filter((i) => !gone.has(i.id)).map((i): ShownSaved => {
      const e = notes.get(i.id);
      if (!e) return i;
      if (e.current) return { ...e.current, conflict: { mine: e.note ?? '', current: e.current } };
      return { ...i, note: e.note ?? '', waiting: !e.refused, refused: e.refused };
    }),
  ];
}

export type Sent = { state: 'done' } | { state: 'wait' } | { state: 'conflict'; current: SavedItem } | { state: 'refused'; message: string };

export async function send(edit: Edit, call: Call): Promise<Sent> {
  const { item, key } = edit;
  try {
    if (edit.kind === 'unsave') await call('DELETE /saved/:id', {}, { id: item.id }, { key });
    else if (edit.kind === 'note') await call('PATCH /saved/:id', { note: edit.note ?? '', version: item.version }, { id: item.id }, { key });
    else {
      const kept = await call('POST /saved', { productId: item.product.id, size: item.size, colour: item.colour, note: item.note }, {}, { key });
      if (item.note && kept.note !== item.note) await call('PATCH /saved/:id', { note: item.note, version: kept.version }, { id: kept.id });
    }
    return { state: 'done' };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (['offline', 'signed_out', 'unavailable', 'rate_limited'].includes(error.code)) return { state: 'wait' };
    if (error.code === 'not_found' && edit.kind === 'unsave') return { state: 'done' };
    const current = error.current as SavedItem | undefined;
    if (error.code === 'conflict' && current) return current.note === edit.note ? { state: 'done' } : { state: 'conflict', current };
    return { state: 'refused', message: error.message };
  }
}
