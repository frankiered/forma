'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Confirm } from '@/components/ui/Confirm';
import { Field, readForm, Select } from '@/components/ui/Field';
import { Fold } from '@/components/ui/Fold';
import { Loading, Problem, Said, State, Trouble } from '@/components/ui/State';
import { MovementFields, RatingFields, readMovement } from '@/components/wardrobe/Ratings';
import type { Input, Outcome, Output } from '@/contract/v1';
import { day, DECISION, feel, localDay, RIDE_UP, VERDICT } from '@/domain/words';
import type { Region } from '@/engine/types';
import { api, refreshAll, useApi, useTask } from '@/lib/data';
import { feltLine, sizeWord } from '@/lib/verdict';
import { SubPage } from './SubPage';

const PREDICTED = { tight: 'tight', fine: 'fine', loose: 'loose' } as const;

/** How often the advice was right, as a sentence. Too little to go on is said as well. */
function Report({ of: r }: { of: Output<'GET /outcomes'>['report'] }) {
  if (!r.regionsChecked) return <p className="part">Once you have kept or returned a few pieces, this page says how often the advice was right.</p>;
  return (
    <div className="part stack">
      <p className="verdict small">Of {r.regionsChecked} parts you judged, the advice was right about {r.regionsAgreed}.</p>
      <p className="soft">{r.unseen === 1 ? 'One piece was' : `${r.unseen} pieces were`} judged before you had seen {r.unseen === 1 ? 'it' : 'them'}. {r.unseen < 10 && 'That is too few to rely on yet.'}</p>
      {r.byVerdict.length > 0 && <ul className="small soft stack close">{r.byVerdict.map((v) => <li key={v.verdict}>{VERDICT[v.verdict]}: {v.kept} kept, {v.returned} returned.</li>)}</ul>}
    </div>
  );
}

function Entry({ of: o }: { of: Outcome }) {
  const { run, busy, problem } = useTask();
  const felt = Object.keys(o.ratings).length ? feltLine(o.ratings) : '';
  return (
    <li className="log-entry">
      <div className="when"><p>{DECISION[o.decision]}</p><p className="small soft">{day(o.happenedOn)}</p></div>
      <div className="stack close">
        <h3><Link href={`/products/${o.productId}?size=${encodeURIComponent(o.size)}`}>{o.productTitle}</Link></h3>
        <p className="small">{[sizeWord(o.size), o.colour].filter(Boolean).join(', ')}{o.verdict && `. Forma said: ${VERDICT[o.verdict].toLowerCase()}`}.</p>
        {felt && <p>{felt}</p>}
        <p className="small soft">{[o.rideUp !== null ? `${RIDE_UP[o.rideUp]}.` : '', o.movement && `${o.movement}.`, o.notes, o.overall !== null ? `${o.overall} of 10.` : ''].filter(Boolean).join(' ')}</p>
        {o.review.length > 0 && <ul className="small stack close">{o.review.map((r) => <li key={r.region} className={r.agrees ? 'works' : 'care'}>{r.label}: expected {PREDICTED[r.predicted]}, felt {feel(r.region as Region, r.felt).toLowerCase()}. {r.agrees ? 'Right.' : 'Wrong.'}</li>)}</ul>}
        <div className="row">
          {o.decision === 'kept' && (o.garmentId ? <Link className="small" href={`/wardrobe/${o.garmentId}`}>In your wardrobe</Link> : <button type="button" className="plain" disabled={busy} onClick={() => void run(async () => { await api('POST /outcomes/:id/wardrobe', {}, { id: o.id }, { key: crypto.randomUUID() }); await refreshAll(); })}>Add it to the wardrobe</button>)}
          <Confirm ask="This removes the note, and what was learned from it." yes="Remove it" onYes={async () => { await api('DELETE /outcomes/:id', {}, { id: o.id }); await refreshAll(); }}>Remove</Confirm>
        </div>
        <Problem text={problem} />
      </div>
    </li>
  );
}

function AddForm() {
  const q = useSearchParams();
  const { data: products } = useApi('GET /products', {}, {});
  const [item, setItem] = useState(q.get('product') ?? '');
  const { data: piece } = useApi(item ? 'GET /products/:id' : null, {}, { id: item });
  const { run, busy, problem } = useTask();
  const [saved, setSaved] = useState(0);
  if (!products) return <Loading what="Reading your pieces" />;
  if (!products.items.length) return <p className="soft">Open a piece in Forma first. Then you can note how it turned out.</p>;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    void run(async () => {
      await api('POST /outcomes', { productId: item, size: f.size!, colour: f.colour ?? '', decision: f.decision as Input<'POST /outcomes'>['decision'], happenedOn: f.date!, ...readMovement(f) }, {}, { key: crypto.randomUUID() });
      setSaved(saved + 1);
      await refreshAll();
    });
  };
  const wished = q.get('product') === item ? q.get('size') ?? '' : '';
  return (
    <form key={saved} className="form" onSubmit={submit}>
      <div className="fields">
        <Select full label="Piece" required value={item} onChange={(e) => setItem(e.target.value)} options={[['', 'Choose'], ...products.items.map((p) => [p.id, p.title] as const)]} />
        {piece && (piece.sizes.length ? <Select key={`s${item}`} label="Size" name="size" defaultValue={piece.sizes.includes(wished) ? wished : piece.analysis.closestSize ?? piece.sizes[0]} options={piece.sizes.map((s) => [s, sizeWord(s)] as const)} /> : <Field label="Size" name="size" required maxLength={20} />)}
        {piece && (piece.colours.length ? <Select key={`c${item}`} label="Color" name="colour" defaultValue={piece.colours.length === 1 ? piece.colours[0] : ''} options={[['', 'Not noted'], ...piece.colours.map((c) => [c, c] as const)]} /> : <Field label="Color" name="colour" maxLength={80} />)}
        <Select label="What happened" name="decision" defaultValue="kept" options={Object.entries(DECISION)} />
        <Field label="Date" type="date" name="date" required defaultValue={localDay()} />
      </div>
      <RatingFields />
      <MovementFields />
      <div className="row"><button className="button" disabled={busy || !piece}>Note it</button>{saved > 0 && <Said>Noted. The next answer takes it into account.</Said>}</div>
      <Problem text={problem} />
    </form>
  );
}

export function LogPage() {
  const { data, error, reload } = useApi('GET /outcomes', {}, {});
  return (
    <SubPage title="What you bought and tried" lead="Orders, returns and fittings. This is how Forma learns what works on you.">
      {!data && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening the log" />)}
      {data && (
        <>
          {data.items.length ? <Report of={data.report} /> : <State title="Nothing noted yet">When something arrives, say what you did with it and how each part felt. Two minutes now makes the next answer better.</State>}
          <div className="folds part"><Fold id="add" title="Note a piece" hint="Ordered, kept, returned, or tried in a store"><AddForm /></Fold></div>
          {data.items.length > 0 && <ul className="log">{data.items.map((o) => <Entry key={o.id} of={o} />)}</ul>}
        </>
      )}
    </SubPage>
  );
}
