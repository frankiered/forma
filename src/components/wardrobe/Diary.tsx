'use client';

import { useState } from 'react';
import { Confirm } from '@/components/ui/Confirm';
import { Field, readForm } from '@/components/ui/Field';
import { Problem, Said } from '@/components/ui/State';
import type { Garment } from '@/contract/v1';
import { day, localDay, RIDE_UP } from '@/domain/words';
import { api, refreshAll, useTask } from '@/lib/data';
import { shrinkPhoto } from '@/lib/photo';
import { feltLine } from '@/lib/verdict';
import { MovementFields, RatingFields, readMovement } from './Ratings';

interface Props { garment: Garment; onChange: (g: Garment) => void }

export function Wears({ garment: g, onChange }: Props) {
  const { run, busy, problem } = useTask();
  const [saved, setSaved] = useState(0);
  return (
    <>
      {g.wears.length > 0 && (
        <ul className="lines part">{g.wears.map((w) => (
          <li key={w.id}><span className="what">{day(w.wornOn)}<br /><span className="small soft">{[Object.keys(w.ratings).length ? feltLine(w.ratings) : '', w.rideUp !== null ? `${RIDE_UP[w.rideUp]}.` : '', w.movement && `${w.movement}.`, w.notes, w.overall !== null ? `${w.overall} of 10.` : ''].filter(Boolean).join(' ')}</span></span></li>
        ))}</ul>
      )}
      <form key={saved} className="form" onSubmit={(e) => {
        e.preventDefault();
        const f = readForm(e.currentTarget);
        void run(async () => {
          onChange(await api('POST /garments/:id/wears', { wornOn: f.date!, ...readMovement(f) }, { id: g.id }, { key: crypto.randomUUID() }));
          setSaved(saved + 1);
        });
      }}>
        <div className="fields"><Field label="Worn on" type="date" name="date" required defaultValue={localDay()} /></div>
        <RatingFields />
        <MovementFields />
        <div className="row"><button className="button" disabled={busy}>Note this day</button>{saved > 0 && <Said>Noted.</Said>}</div>
        <Problem text={problem} />
      </form>
    </>
  );
}

export function Washes({ garment: g, onChange }: Props) {
  const { run, busy, problem } = useTask();
  const [saved, setSaved] = useState(0);
  return (
    <>
      {g.washes.length > 0 && <ul className="lines part">{g.washes.map((w) => <li key={w.id}><span className="what">{day(w.washedOn)}<br /><span className="small soft">{[w.method, w.notes].filter(Boolean).join('. ') || 'No details noted'}</span></span></li>)}</ul>}
      <form key={saved} className="form" onSubmit={(e) => {
        e.preventDefault();
        const f = readForm(e.currentTarget);
        void run(async () => {
          onChange(await api('POST /garments/:id/washes', { washedOn: f.date!, method: f.method ?? '', notes: f.notes ?? '' }, { id: g.id }, { key: crypto.randomUUID() }));
          setSaved(saved + 1);
        });
      }}>
        <div className="fields">
          <Field label="Washed on" type="date" name="date" required defaultValue={localDay()} />
          <Field label="How" name="method" maxLength={200} placeholder="Cold, dried flat" />
          <Field full label="What changed" name="notes" maxLength={1000} placeholder="A little shorter" />
        </div>
        <div className="row"><button className="button" disabled={busy}>Note this wash</button>{saved > 0 && <Said>Noted.</Said>}</div>
        <Problem text={problem} />
      </form>
    </>
  );
}

export function Photos({ garment: g, onChange }: Props) {
  const { run, busy, problem, setProblem } = useTask();
  const [saved, setSaved] = useState(0);
  const [ready, setReady] = useState<{ blob: Blob; url: string }>();
  const pick = async (file: File | undefined) => {
    if (ready) URL.revokeObjectURL(ready.url);
    setReady(undefined);
    setProblem('');
    if (!file) return;
    try {
      const blob = await shrinkPhoto(file);
      setReady({ blob, url: URL.createObjectURL(blob) });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That picture could not be opened.');
    }
  };
  return (
    <>
      {g.photos.length > 0 && (
        <ul className="catalog part photos">{g.photos.map((p) => (
          <li key={p.id}>
            <div className="mat"><img src={p.url} alt={p.caption || `${g.name}, photo`} loading="lazy" /></div>
            <p className="small">{p.caption || 'No caption'}</p>
            <Confirm ask="This deletes the photo for good." yes="Delete it" onYes={async () => { await api('DELETE /photos/:id', {}, { id: p.id }); await refreshAll(); }}>Delete</Confirm>
          </li>
        ))}</ul>
      )}
      <form key={saved} className="form" onSubmit={(e) => {
        e.preventDefault();
        const caption = readForm(e.currentTarget).caption ?? '';
        if (!ready) return setProblem('Choose a picture first.');
        const form = new FormData();
        form.set('file', ready.blob, 'photo.jpg');
        form.set('caption', caption);
        void run(async () => {
          onChange(await api('POST /garments/:id/photos', { caption }, { id: g.id }, { form, key: crypto.randomUUID() }));
          URL.revokeObjectURL(ready.url);
          setReady(undefined);
          setSaved(saved + 1);
        });
      }}>
        <p className="small soft">The picture is made smaller on this device first, and its place, date and camera are left out. Only you can see it.</p>
        <div className="fields">
          <Field label="Picture" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void pick(e.target.files?.[0])} />
          <Field label="Caption" name="caption" maxLength={200} placeholder="Front, arms down" />
        </div>
        {ready && <div className="mat preview"><img src={ready.url} alt="The picture you chose" /></div>}
        <div className="row"><button className="button" disabled={busy || !ready}>{busy ? 'Sending it' : 'Add the photo'}</button>{saved > 0 && <Said>Added.</Said>}</div>
        <Problem text={problem} />
      </form>
    </>
  );
}
