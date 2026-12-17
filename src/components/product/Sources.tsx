'use client';

import { useState } from 'react';
import { Problem } from '@/components/ui/State';
import type { Product } from '@/contract/v1';
import { day, host, LANDMARK, METHOD, RELIABILITY, spoken, STRETCH } from '@/domain/words';
import type { Stretch, Unit } from '@/engine/types';
import { formatLength } from '@/engine/units';
import { api } from '@/lib/data';
import { useVersioned } from '@/lib/useVersioned';
import { inSentence } from '@/lib/verdict';

const NAMES: Record<string, string> = { composition: 'Fabric', country: 'Made in', fit: 'Fit, in the shop’s words', stretch: 'Stretch', hemType: 'Hem' };
const ORIGIN = { import: 'Read from the page', paste: 'From the chart you pasted', manual: 'Typed in by you', ai: 'From a chat, unverified' } as const;

/** A long page can leave dozens of remarks. The first ones are enough until someone asks. */
function Remarks({ of: all }: { of: string[] }) {
  const [every, setEvery] = useState(false);
  const shown = every ? all : all.slice(0, 5);
  return (
    <div className="part"><h3>While reading</h3>
      <ul className="marks small">{shown.map((n, i) => <li key={`${i}${n}`}>{n}</li>)}</ul>
      {shown.length < all.length && <p><button type="button" className="plain" onClick={() => setEvery(true)}>Show all {all.length}</button></p>}
    </div>
  );
}

export function Sources({ product: p, size, unit, onChange }: { product: Product; size: string; unit: Unit; onChange: (p: Product) => void }) {
  const { save, busy, problem } = useVersioned<Product>();
  // The dot moves at once. If the answer is no, it moves back and the reason shows below.
  const [asked, setAsked] = useState('');
  const choose = (id: string) => {
    setAsked(id);
    void save(p.version, (version) => api('PATCH /products/:id', { chooseMeasurementId: id, version }, { id: p.id }), onChange);
  };
  const rows = p.measurements.filter((m) => m.size === size);
  return (
    <>
      {p.disagreements.length > 0 && (
        <div className="part">
          <h3>Where two sources disagree</h3>
          {p.disagreements.map((d) => (
            <fieldset key={`${d.size}${d.field}`} disabled={busy}>
              <legend>{d.label}, {inSentence(d.size)}. {d.settled ? 'You have settled this one.' : 'Which one should count?'}</legend>
              {p.measurements.filter((m) => d.optionIds.includes(m.id)).map((m) => (
                <label key={m.id} className="check"><input type="radio" name={`${d.size}${d.field}`} checked={busy && d.optionIds.includes(asked) ? m.id === asked : m.inUse} onChange={() => choose(m.id)} /><span>{formatLength(m.cm, unit)}. <span className="soft">{RELIABILITY[m.reliability]}: “{m.excerpt}”</span></span></label>
              ))}
            </fieldset>
          ))}
          <Problem text={problem} />
        </div>
      )}
      <div className="part">
        <h3>Facts</h3>
        {p.evidence.length ? (
          <dl className="facts-list">{p.evidence.map((e) => (
            <div key={`${e.field}${e.value}`}>
              <dt>{NAMES[e.field] ?? spoken(e.field)}</dt>
              <dd>
                {e.field === 'stretch' ? STRETCH[e.value as Stretch] ?? e.value : e.value}
                <span className="fine soft">{e.editedByYou ? 'Changed by you. ' : `“${e.excerpt}” `}{host(e.sourceUrl) && <><a href={e.sourceUrl} target="_blank" rel="noopener noreferrer">{host(e.sourceUrl)}</a>, </>}{day(e.fetchedAt)}</span>
              </dd>
            </div>
          ))}</dl>
        ) : <p className="soft">Nothing was read from a shop. What you see was typed in.</p>}
      </div>
      {size && (
        <div className="part">
          <h3>Numbers for the {inSentence(size)}</h3>
          {rows.length ? (
            <div className="scroll" tabIndex={0} role="region" aria-label="Where the numbers came from"><table className="chart">
              <thead><tr><th scope="col">Part</th><th scope="col">Flat</th><th scope="col">Where from</th><th scope="col">How measured</th></tr></thead>
              <tbody>{rows.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.label}</th><td>{formatLength(m.cm, unit)}{!m.inUse && <span className="sub">Not used</span>}</td>
                  <td>{ORIGIN[m.origin]}<span className="sub">{RELIABILITY[m.reliability]}{m.excerpt ? `, “${m.excerpt}”` : ''}</span></td><td>{METHOD[m.method]}<span className="sub">{LANDMARK[m.landmark]}</span></td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="soft">No measurements are known for this size.</p>}
        </div>
      )}
      {(p.importNotes.length > 0 || p.leftOut.length > 0) && <Remarks of={[...p.importNotes, ...p.leftOut.map((l) => `${l.what} was left out. ${l.why}`)]} />}
    </>
  );
}
