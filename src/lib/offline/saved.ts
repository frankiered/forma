'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { SavedItem } from '@/contract/v1';
import { api, refreshAll, useApi } from '../data';
import { addEdit, overlay, send, type Edit, type ShownSaved } from './edits';
import { getKept, keep, wipe } from './store';

let edits: Edit[] = [];
let owner: string | null = null;
let sending = false;
let loaded: Promise<void> | undefined;
const watchers = new Set<() => void>();
const NONE: Edit[] = [];
const change = (next: Edit[]) => {
  edits = next;
  watchers.forEach((w) => w());
  return keep('edits', next);
};
const ready = () => (loaded ??= getKept('edits').then((e) => {
  if (e?.length) void change([...e, ...edits]);
}));

/** Sends what is waiting, oldest first. Stops when the connection does. */
export async function flush() {
  await ready();
  if (sending || !owner) return;
  sending = true;
  try {
    for (;;) {
      const edit = edits.find((e) => !e.current && !e.refused);
      if (!edit) break;
      const sent = await send(edit, api);
      if (sent.state === 'wait') break;
      if (sent.state === 'done') {
        // The list is read before the wish is dropped, so nothing flickers back for a moment.
        await refreshAll();
        await change(edits.filter((e) => e !== edit));
      } else await change(edits.map((e) => (e === edit ? { ...e, ...(sent.state === 'conflict' ? { current: sent.current } : { refused: sent.message }) } : e)));
    }
  } finally {
    sending = false;
  }
}

/** Edits belong to one person. Someone else signing in on this device starts clean. */
export async function claim(id: string) {
  const before = await getKept('owner');
  if (before && before !== id) {
    await wipe();
    edits = [];
  }
  await keep('owner', id);
  owner = id;
  await flush();
}
export async function forgetDevice() {
  edits = [];
  owner = null;
  await wipe();
  sessionStorage.clear();
  localStorage.clear();
}

const wish = async (edit: Omit<Edit, 'key' | 'at'>) => {
  await ready();
  const made = { ...edit, key: crypto.randomUUID(), at: Date.now() } as Edit;
  // A piece saved offline has no number from the server yet, so it goes by its key.
  if (made.kind === 'save') made.item = { ...made.item, id: made.key };
  await change(addEdit(edits, made));
  await flush();
};
export const savePiece = (item: SavedItem) => wish({ kind: 'save', item });
export const unsavePiece = (item: SavedItem) => wish({ kind: 'unsave', item });
export const writeNote = (item: SavedItem, note: string) => wish({ kind: 'note', item, note });

/** After a conflict: send yours on top of the newer version, or let the newer one stand. */
export async function settle(id: string, choice: 'mine' | 'newer') {
  const edit = edits.find((e) => e.kind === 'note' && e.item.id === id);
  if (!edit) return;
  await change(edits.filter((e) => e !== edit));
  if (choice === 'mine' && edit.current) await writeNote(edit.current, edit.note ?? '');
  else await refreshAll();
}
export const dropRefused = (id: string) => change(edits.filter((e) => !(e.refused && (e.key === id || e.item.id === id))));

export const useEdits = (): Edit[] => useSyncExternalStore((w) => {
  watchers.add(w);
  void ready();
  return () => void watchers.delete(w);
}, () => edits, () => NONE);

/** The saved list: from the API when it answers, from this device when it does not. */
export function useSaved() {
  const { data, error, at, reload } = useApi('GET /saved', {}, {});
  const waiting = useEdits();
  const [kept, setKept] = useState<{ items: SavedItem[]; at: number }>();
  useEffect(() => {
    if (data) void keep('saved', { items: data.items, at });
  }, [data, at]);
  const unreachable = !data && error?.code === 'offline';
  useEffect(() => {
    if (unreachable) void getKept('saved').then(setKept);
  }, [unreachable]);
  const source = data ? { items: data.items, at } : kept;
  const items: ShownSaved[] | undefined = source && overlay(source.items, waiting);
  /** Set when the list on screen may be out of date. */
  const oldSince = source && error ? source.at : null;
  return { items, error, oldSince, reload };
}
