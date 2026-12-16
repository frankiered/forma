'use client';

import { useState, type FormEvent } from 'react';
import { Clash } from '@/components/ui/Clash';
import { Check, Field, readForm, Select } from '@/components/ui/Field';
import { Problem, Said } from '@/components/ui/State';
import type { Input, Product } from '@/contract/v1';
import { CATEGORIES, CATEGORY_IDS } from '@/domain/categories';
import { HEM, STRETCH } from '@/domain/words';
import type { Unit } from '@/engine/types';
import { formatNumber, parseLength } from '@/engine/units';
import { api, useTask } from '@/lib/data';
import { useVersioned } from '@/lib/useVersioned';

type Rows = Input<'PUT /products/:id/measurements'>['rows'];
export const STRETCHES = Object.entries(STRETCH) as [string, string][];
export const HEMS = Object.entries(HEM) as [string, string][];
export const CUTS = [['standard', 'Standard shoulder'], ['unusual', 'Raglan, dropped or oversized']] as const;
export const TYPES = CATEGORY_IDS.map((c) => [c, `${CATEGORIES[c].label}${CATEGORIES[c].calibrated ? '' : ', not scored'}`] as const);

/** Type numbers straight into a chart of sizes. Only the cells you change are kept. */
export function NumberGrid({ product: p, unit, onChange }: { product: Product; unit: Unit; onChange: (p: Product) => void }) {
  const { run, busy, problem, setProblem } = useTask();
  const [added, setAdded] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [mine, setMine] = useState(false);
  const [done, setDone] = useState(false);
  const [cells, setCells] = useState<Record<string, string>>({});
  const columns = [...p.sizes, ...added.filter((s) => !p.sizes.includes(s))];
  const shown = (size: string, field: string) => {
    const m = p.measurements.find((x) => x.size === size && x.field === field && x.inUse);
    return m ? formatNumber(m.cm, unit) : '';
  };
  const save = () => {
    const rows: Rows = [];
    for (const [key, text] of Object.entries(cells)) {
      const [size, field] = key.split('|') as [string, string];
      if (text.trim() === shown(size, field)) continue;
      const value = text.trim() ? parseLength(text) : null;
      if (text.trim() && !value) return setProblem(`“${text}” is not a length. Use a number such as 52 or 20 1/2.`);
      rows.push({ size, field, value: value?.value ?? null, unit: value?.unit ?? unit, method: mine ? 'flat_rested' : 'flat_retailer', landmark: 'same', reliability: mine ? 'owner_measured' : 'manual' });
    }
    if (!rows.length) return setProblem('Nothing has changed yet.');
    void run(async () => {
      onChange(await api('PUT /products/:id/measurements', { rows }, { id: p.id }));
      setCells({});
      setDone(true);
    });
  };
  const addSize = () => {
    const size = name.trim().toUpperCase();
    if (size && !columns.includes(size)) setAdded([...added, size]);
    setName('');
  };
  return (
    <div className="stack wide">
      <p className="small soft">Widths in {unit === 'cm' ? 'centimeters' : 'inches'}, garment lying flat and at rest. Empty a cell to drop your number and go back to the shop’s.</p>
      {columns.length > 0 && (
        <div className="scroll" tabIndex={0} role="region" aria-label="Numbers by size"><table className="chart entry">
          <thead><tr><td />{columns.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead>
          <tbody>{p.measurable.map((f) => (
            <tr key={f.key}><th scope="row">{f.label}<span className="sub">{f.how}</span></th>{columns.map((s) => (
              <td key={s}><input inputMode="decimal" aria-label={`${f.label}, size ${s}`} value={cells[`${s}|${f.key}`] ?? shown(s, f.key)} onChange={(e) => { setDone(false); setCells({ ...cells, [`${s}|${f.key}`]: e.target.value }); }} /></td>
            ))}</tr>
          ))}</tbody>
        </table></div>
      )}
      <div className="row foot">
        <Field label={columns.length ? 'Another size' : 'First size'} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
        <button type="button" className="button quiet" onClick={addSize}>Add this size</button>
      </div>
      {columns.length > 0 && (
        <>
          <Check checked={mine} onChange={(e) => setMine(e.target.checked)}>I measured this piece myself</Check>
          <div className="row"><button type="button" className="button" disabled={busy} onClick={save}>Save the numbers</button>{done && <Said>Saved. The advice above now uses them.</Said>}</div>
        </>
      )}
      <Problem text={problem} />
    </div>
  );
}

const DETAILS = [['title', 'Name'], ['brand', 'Brand'], ['category', 'Type'], ['composition', 'Fabric'], ['stretch', 'Stretch'], ['hemType', 'Hem'], ['cut', 'Cut'], ['notes', 'Notes']] as const;
type Detail = (typeof DETAILS)[number][0];

export function DetailFields({ of: p }: { of?: { [K in Detail]: Product[K] } }) {
  return (
    <>
      <Field full label="Name" name="title" required maxLength={200} defaultValue={p?.title} />
      <Field label="Brand" name="brand" maxLength={80} defaultValue={p?.brand} />
      <Select label="Type" name="category" defaultValue={p?.category ?? 'tshirt'} options={TYPES} />
      <Field label="Fabric" name="composition" maxLength={200} defaultValue={p?.composition} placeholder="100% cotton" />
      <Select label="Stretch" name="stretch" defaultValue={p?.stretch ?? 'unknown'} options={STRETCHES} />
      <Select label="Hem" name="hemType" defaultValue={p?.hemType ?? 'unknown'} options={HEMS} />
      <Select label="Cut" name="cut" defaultValue={p?.cut ?? 'standard'} options={CUTS} />
      <Field full label="Notes" name="notes" maxLength={2000} defaultValue={p?.notes} />
    </>
  );
}

export function Details({ product: p, onChange }: { product: Product; onChange: (p: Product) => void }) {
  const { save, busy, problem, clash, keepMine, keepNewer } = useVersioned<Product>();
  const [mine, setMine] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    // Only what you changed counts as your correction. The rest still follows the shop.
    const change = Object.fromEntries(DETAILS.filter(([k]) => f[k] !== undefined && f[k] !== p[k]).map(([k]) => [k, f[k]!]));
    setMine(change);
    void save(p.version, (version) => api('PATCH /products/:id', { ...change, version }, { id: p.id }), (next) => {
      onChange(next);
      setDone(true);
    });
  };
  return (
    <form className="form" onSubmit={submit} onChange={() => setDone(false)}>
      <div className="fields"><DetailFields of={p} /></div>
      <div className="row"><button className="button" disabled={busy}>Save the details</button>{done && <Said>Saved. Your corrections stay when the page is read again.</Said>}</div>
      {clash && <Clash busy={busy} onMine={keepMine} onNewer={keepNewer} rows={DETAILS.filter(([k]) => k in mine).map(([k, label]) => ({ label, mine: mine[k] ?? '', newer: clash[k] }))} />}
      <Problem text={problem} />
    </form>
  );
}
