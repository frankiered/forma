'use client';

import { useState } from 'react';
import { Area, Select } from '@/components/ui/Field';
import { Problem, Said } from '@/components/ui/State';
import type { Input, Output, Product } from '@/contract/v1';
import { LANDMARK, METHOD } from '@/domain/words';
import type { Unit } from '@/engine/types';
import { formatLength } from '@/engine/units';
import { api, useTask } from '@/lib/data';

type Options = NonNullable<Input<'POST /charts/read'>['options']>;
type Chart = Output<'POST /charts/read'>;
const KINDS = [['garment_loop', 'All the way around the garment'], ['body', 'The body it is meant to fit'], ['garment_flat', 'The garment laid flat']] as const;

/** Reads a pasted size chart, asks what it cannot know, and saves nothing until you agree. */
export function PasteChart({ product: p, unit, onChange }: { product: Product; unit: Unit; onChange: (p: Product) => void }) {
  const { run, busy, problem } = useTask();
  const [text, setText] = useState('');
  const [options, setOptions] = useState<Options>({});
  const [chart, setChart] = useState<Chart | null>(null);
  const [saved, setSaved] = useState(false);
  const known = p.measurable.map((m) => m.key);
  const read = (next: Options) => {
    setOptions(next);
    setSaved(false);
    void run(async () => setChart(await api('POST /charts/read', { text, options: { ...next, knownSizes: p.sizes, category: p.category } }, {})));
  };
  const asks = (q: Chart['questions'][number]) => chart?.questions.includes(q);
  const usable = chart?.measurements.filter((m) => known.includes(m.field)) ?? [];
  const ranges = chart?.bodyRanges ?? [];
  const found = usable.length + ranges.length;
  const keep = () => void run(async () => {
    let next = p;
    if (ranges.length) next = await api('PUT /products/:id/body-ranges', { rows: ranges }, { id: p.id });
    const rows = usable.map((m) => ({ size: m.size, field: m.field, value: m.originalValue, unit: m.originalUnit, loop: m.method === 'circumference_halved', method: m.method, landmark: m.landmark, origin: 'paste' as const, excerpt: m.excerpt }));
    if (rows.length) next = await api('PUT /products/:id/measurements', { rows }, { id: p.id });
    onChange(next);
    setSaved(true);
  });
  return (
    <div className="form">
      <Area label="Size chart" hint="Copy the whole table from the shop, with its headings and its unit." rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Size\tS\tM\tL\nChest (cm)\t50\t52\t54'} />
      <button type="button" className="button quiet" disabled={busy || !text.trim()} onClick={() => read({})}>Read the chart</button>
      {asks('unit') && (
        <fieldset><legend>The chart does not say which unit it uses.</legend>
          <div className="row asked"><button type="button" className="button quiet" onClick={() => read({ ...options, unit: 'cm' })}>Centimeters</button><button type="button" className="button quiet" onClick={() => read({ ...options, unit: 'in' })}>Inches</button></div>
        </fieldset>
      )}
      {asks('kind') && (
        <fieldset><legend>These numbers are too large for a garment laid flat. What do they describe?</legend>
          <div className="row asked">{KINDS.map(([kind, label]) => <button key={kind} type="button" className="button quiet" onClick={() => read({ ...options, kind })}>{label}</button>)}</div>
        </fieldset>
      )}
      {asks('size') && <Select label="Which size do these numbers belong to?" value="" onChange={(e) => e.target.value && read({ ...options, size: e.target.value })} options={[['', 'Choose'], ...(p.sizes.length ? p.sizes : ['XS', 'S', 'M', 'L', 'XL', 'XXL']).map((s) => [s, s] as const)]} />}
      {chart && !chart.questions.length && !found && !chart.leftOut.length && <p className="care small" role="status">No size table was found in that text. Include the row with the size names.</p>}
      {usable.length > 0 && (
        <div className="scroll" tabIndex={0} role="region" aria-label="What was read"><table className="chart">
          <caption>What was read. Nothing is saved yet.</caption>
          <thead><tr><th scope="col">Size</th><th scope="col">In the chart</th><th scope="col">Flat</th><th scope="col">Taken as</th></tr></thead>
          <tbody>{usable.map((m) => <tr key={`${m.size}${m.field}`}><td>{m.size}</td><td>{m.excerpt}</td><td>{formatLength(m.cm, unit)}</td><td>{m.label}<span className="sub">{METHOD[m.method]}. {LANDMARK[m.landmark]}.</span></td></tr>)}</tbody>
        </table></div>
      )}
      {ranges.length > 0 && <p className="small">This is a body chart for {[...new Set(ranges.map((r) => r.size))].join(', ')}. It can suggest a label size, but says nothing about how the garment fits.</p>}
      {!!chart?.leftOut.length && <div className="stack close small"><p>Left out:</p><ul className="marks">{chart.leftOut.map((r) => <li key={r.what + r.why}>{r.what}. {r.why}</li>)}</ul></div>}
      {found > 0 && !saved && <button type="button" className="button" disabled={busy} onClick={keep}>Use these numbers</button>}
      {saved && <Said>Saved. The advice above now uses them.</Said>}
      <Problem text={problem} />
    </div>
  );
}
