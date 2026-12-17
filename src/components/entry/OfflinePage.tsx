'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BRAND } from '@/brand';
import { SavedLook } from '@/components/saved/SavedLook';
import type { SavedItem } from '@/contract/v1';
import { useOnline } from '@/lib/data';
import { overlay } from '@/lib/offline/edits';
import { useEdits } from '@/lib/offline/saved';
import { getKept } from '@/lib/offline/store';
import { updatedAt } from '@/lib/when';

const SAYS = {
  offline: ['No connection', 'This page opens again by itself once you are connected. Until then, here is what this device remembers.'],
  unreachable: ['Forma does not answer', 'Your device is connected, so the trouble is on Forma’s side. Try again in a moment. Until then, here is what this device remembers.'],
  online: ['You are online', 'Nothing is in the way. This page only matters without a connection.'],
} as const;

/** Shown in place of any page that cannot be reached. It holds nothing of yours itself: the list comes from this device. */
export function OfflinePage() {
  const online = useOnline();
  const edits = useEdits();
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    // Someone opened this page by its own address, so there is no other page to go back to.
    const direct = location.pathname === '/offline';
    setAsked(direct);
    const again = () => { if (!direct) location.reload(); };
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, []);
  const state = asked && online ? 'online' : online ? 'unreachable' : 'offline';
  const [kept, setKept] = useState<{ items: SavedItem[]; at: number } | null>();
  useEffect(() => void getKept('saved').then((s) => setKept(s ?? null), () => setKept(null)), []);
  const items = kept ? overlay(kept.items, edits) : [];
  return (
    <div className="page offline">
      <p className="wordmark">{BRAND.name}</p>
      <div className="page-head">
        <h1>{SAYS[state][0]}</h1>
        <p className="lead">{SAYS[state][1]}</p>
      </div>
      {state === 'online' ? <Link className="button" href="/">Go to search</Link> : <button type="button" className="button quiet" onClick={() => location.reload()}>Try again</button>}
      {kept === null && <p className="soft offline-list">No saved pieces are kept on this device yet.</p>}
      {!!kept && (
        <section className="offline-list" aria-labelledby="kept">
          <div className="page-head"><h2 id="kept">Saved</h2><p className="lead small">{updatedAt(kept.at)}. Prices and stock may have changed since.</p></div>
          {items.length ? <div className="catalog">{items.map((s) => <SavedLook key={s.id} item={s} still>{s.note && <p className="note">{s.note}</p>}</SavedLook>)}</div> : <p className="soft">Nothing was saved.</p>}
        </section>
      )}
    </div>
  );
}
