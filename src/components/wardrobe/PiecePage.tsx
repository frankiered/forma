'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plate } from '@/components/product/Plate';
import { Confirm } from '@/components/ui/Confirm';
import { Fold } from '@/components/ui/Fold';
import { Loading, Said, Trouble } from '@/components/ui/State';
import type { Garment } from '@/contract/v1';
import { CATEGORIES } from '@/domain/categories';
import { day, HEM, METHOD, STRETCH } from '@/domain/words';
import { formatLength } from '@/engine/units';
import { api, refreshAll, remember, useApi, usePreferences } from '@/lib/data';
import { feltLine, verdictSize } from '@/lib/verdict';
import { Photos, Washes, Wears } from './Diary';
import { GarmentForm } from './GarmentForm';
import { RatingList } from './Ratings';
import { cutOf } from './WardrobePage';

export function PiecePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const unit = usePreferences()?.unit;
  const { data: g, error, reload } = useApi('GET /garments/:id', {}, { id });
  const [edited, setEdited] = useState(false);
  if (!g || !unit) {
    return (
      <div className="page"><h1 className="hidden">Piece you own</h1>
        {error ? <Trouble error={error} retry={() => void reload()}><Link className="plain" href="/wardrobe">Go to the wardrobe</Link></Trouble> : <Loading what="Opening the piece" />}
      </div>
    );
  }
  const change = (next: Garment) => {
    remember('GET /garments/:id', {}, { id }, next);
    void refreshAll();
  };
  const line = feltLine(g.currentFeedback);
  const facts = [['Color', g.colour], ['Fabric', g.composition], ['Stretch', g.stretch === 'unknown' ? '' : STRETCH[g.stretch]], ['Hem', g.hemType === 'unknown' ? '' : HEM[g.hemType]], ['Washed', g.washState], ['Style number', g.reference]].filter(([, v]) => v);
  const last = g.wears[0];
  return (
    <div className="page piece">
      <button type="button" className="back plain" onClick={() => router.back()}>Back</button>
      <article className="spread">
        <Plate images={g.photos.map((p) => p.url)} alt={g.name} cut={cutOf(g)} />
        <div>
          <p className={`verdict ${verdictSize(line)}`}>{line}</p>
          <div className="advice-more">{g.notes && <p>{g.notes}</p>}</div>
          <div className="name-line"><div><h1>{g.name}</h1><p className="small soft">{[g.brand, g.labelSize && `Size ${g.labelSize}`, CATEGORIES[g.category].label].filter(Boolean).join('. ')}</p></div></div>
          {g.measurements.length ? (
            <dl className="pairs numbers">{g.measurements.map((m) => <div key={m.field}><dt>{m.label}</dt><dd className="figures">{formatLength(m.cm, unit)}</dd></div>)}</dl>
          ) : <p className="soft part">Not measured yet. Add its numbers below, and new pieces can be held against it.</p>}
          <p className="small soft">{g.isReference ? 'New pieces are held against this one.' : 'Kept for reference. New pieces are not held against it.'}</p>
        </div>
      </article>
      <div className="folds">
        <Fold id="facts" title="Cloth and cut" hint={g.composition || 'Fabric not noted'}>
          {facts.length ? <dl className="pairs part">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <p className="soft part">Nothing noted yet.</p>}
          {g.measurements.some((m) => m.method !== 'flat_rested') && <p className="small soft">{g.measurements.filter((m) => m.method !== 'flat_rested').map((m) => `${m.label}: ${METHOD[m.method].toLowerCase()}`).join('. ')}.</p>}
        </Fold>
        <Fold id="feel" title="How it feels" hint="Part by part"><RatingList ratings={g.currentFeedback} /></Fold>
        <Fold id="wears" title="Days worn" hint={last ? `${g.wears.length} noted, last on ${day(last.wornOn)}` : 'None noted yet'}><Wears garment={g} onChange={change} /></Fold>
        <Fold id="washes" title="Washes" hint={g.washes[0] ? `${g.washes.length} noted, last on ${day(g.washes[0].washedOn)}` : 'None noted yet'}><Washes garment={g} onChange={change} /></Fold>
        <Fold id="photos" title="Photos" hint={g.photos.length ? `${g.photos.length} kept` : 'None yet'}><Photos garment={g} onChange={change} /></Fold>
        <Fold id="edit" title="Change this piece" hint="Its numbers, its details, or take it out">
          <div className="stack wide">
            <GarmentForm key={g.version} garment={g} unit={unit} onDone={(next) => { change(next); setEdited(true); }} />
            {edited && <Said>Saved.</Said>}
            <hr />
            <Confirm ask="This deletes the piece with its wears, washes and photos." yes="Delete it" onYes={async () => { await api('DELETE /garments/:id', {}, { id }); router.push('/wardrobe'); }}>Take this piece out of the wardrobe</Confirm>
          </div>
        </Fold>
      </div>
    </div>
  );
}
