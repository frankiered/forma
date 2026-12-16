'use client';

import { useEffect, useState } from 'react';
import { BRAND } from '@/brand';
import { SavedLook } from '@/components/saved/SavedLook';
import type { SavedItem } from '@/contract/v1';
import { useOnline } from '@/lib/data';
import { overlay } from '@/lib/offline/edits';
import { useEdits } from '@/lib/offline/saved';
import { getKept } from '@/lib/offline/store';
import { updatedAt } from '@/lib/when';

/** Shown in place of any page that cannot be reached. It holds nothing of yours itself: the list comes from this device. */
export function OfflinePage() {
  const online = useOnline();
  const edits = useEdits();
  const [kept, setKept] = useState<{ items: SavedItem[]; at: number } | null>();
  useEffect(() => void getKept('saved').then((s) => setKept(s ?? null), () => setKept(null)), []);
  const items = kept ? overlay(kept.items, edits) : [];
  return (
    <div className="page offline">
      <p className="wordmark">{BRAND.name}</p>
      <div className="page-head">
        <h1>{online ? 'You are back online' : 'No connection'}</h1>
        <p className="lead">{online ? 'Open the page again to see the latest.' : 'This page opens again once you are connected. Until then, here is what this device remembers.'}</p>
      </div>
      <button type="button" className={`button${online ? '' : ' quiet'}`} onClick={() => location.reload()}>Try again</button>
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
