'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Clash } from '@/components/ui/Clash';
import { Area, readForm } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Loading, State, Trouble } from '@/components/ui/State';
import type { ShownSaved } from '@/lib/offline/edits';
import { dropRefused, settle, unsavePiece, useSaved, writeNote } from '@/lib/offline/saved';
import { sizeWord } from '@/lib/verdict';
import { updatedAt } from '@/lib/when';
import { SavedLook } from './SavedLook';

export const compareAddress = (a: ShownSaved, b: ShownSaved) => `/compare?${new URLSearchParams({ a: a.product.id, sizeA: a.size, b: b.product.id, sizeB: b.size })}`;

function NoteSheet({ item, onClose }: { item: ShownSaved; onClose: () => void }) {
  return (
    <Sheet title="A note to yourself" onClose={onClose}>
      <form className="stack wide" onSubmit={(e) => { e.preventDefault(); void writeNote(item, readForm(e.currentTarget).note ?? ''); onClose(); }}>
        <Area label={item.product.title} name="note" maxLength={300} rows={4} defaultValue={item.note} hint="Up to 300 letters. Only you see it." />
        <button className="button">Keep the note</button>
      </form>
    </Sheet>
  );
}

/** The saved list as a lookbook, and the tools that belong to each piece. Works offline from this device's copy. */
export function SavedPage() {
  const router = useRouter();
  const { items, error, oldSince, reload } = useSaved();
  const [writing, setWriting] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const noting = items?.find((s) => s.id === writing);
  const [a, b] = picked.map((id) => items?.find((s) => s.id === id));
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id].slice(-2));
  const called = (s: ShownSaved) => `${s.product.title}, ${sizeWord(s.size).toLowerCase()}`;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Saved</h1>
        {!!items && items.length > 1 && <button type="button" className="button quiet" aria-pressed={picking} onClick={() => { setPicking(!picking); setPicked([]); }}>{picking ? 'Stop comparing' : 'Compare two'}</button>}
        {oldSince !== null && <p className="lead small" role="status">{updatedAt(oldSince)}. {error?.code === 'offline' ? 'This is the copy kept on this device.' : 'Forma could not read a newer list.'}</p>}
      </div>
      {!items && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening your saved pieces" />)}
      {items?.length === 0 && <State title="Nothing saved yet" actions={<Link className="button" href="/">Find something</Link>}>Open a piece and press Save. It stays here with the advice it had that day, so you can check it against the real thing.</State>}
      {!!items?.length && (
        <div className={`lookbook${picking ? ' picking' : ''}`}>
          {items.map((s, i) => (
            <SavedLook key={s.id} item={s} eager={i === 0} heading="h2">
              {s.note && !s.conflict && <p className="note">{s.note}</p>}
              {s.conflict && <Clash rows={[{ label: 'Your note', mine: s.conflict.mine, newer: s.conflict.current.note }]} onMine={() => void settle(s.id, 'mine')} onNewer={() => void settle(s.id, 'newer')} />}
              {s.refused && <p className="problem">{s.refused} <button type="button" className="plain" onClick={() => void dropRefused(s.id)}>Let it go</button></p>}
              {picking ? <label className="pick"><input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} /><span className="hidden">Compare {called(s)}</span></label> : (
                <div className="tools">
                  <button type="button" className="plain" aria-label={`${s.note ? 'Change note' : 'Add note'} on ${called(s)}`} onClick={() => setWriting(s.id)}>{s.note ? 'Change note' : 'Add note'}</button>
                  <button type="button" className="plain" aria-label={`Take off ${called(s)}`} onClick={() => void unsavePiece(s)}>Take off</button>
                </div>
              )}
            </SavedLook>
          ))}
        </div>
      )}
      {picking && (
        <div className="pick-bar" role="status">
          <p className="small">{a && b ? `${called(a)}, against ${called(b)}` : a ? `${called(a)}. Pick one more.` : 'Pick two pieces.'}</p>
          <button type="button" className="button" disabled={!a || !b} onClick={() => a && b && router.push(compareAddress(a, b))}>Compare them</button>
        </div>
      )}
      {noting && <NoteSheet item={noting} onClose={() => setWriting(null)} />}
    </div>
  );
}
