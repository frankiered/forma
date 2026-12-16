'use client';

import { useState, type FormEvent } from 'react';
import { CUTS, HEMS, STRETCHES, TYPES } from '@/components/product/Correct';
import { Clash } from '@/components/ui/Clash';
import { Area, Check, Field, readForm, Select } from '@/components/ui/Field';
import { Problem } from '@/components/ui/State';
import type { Garment, Input } from '@/contract/v1';
import { CATEGORIES, type CategoryId } from '@/domain/categories';
import type { Unit } from '@/engine/types';
import { formatNumber, parseLength } from '@/engine/units';
import { api } from '@/lib/data';
import { useVersioned } from '@/lib/useVersioned';
import { RatingFields, readOverall, readRatings } from './Ratings';

type Draft = Input<'POST /garments'>;
const measured = (m: Draft['measurements'] | Garment['measurements'], unit: Unit) =>
  (Array.isArray(m) ? m.map((x) => `${x.label} ${formatNumber(x.cm, unit)}`) : []).join(', ');

/** A piece you own: what it is, its numbers, and how it feels. */
export function GarmentForm({ garment: g, unit, onDone }: { garment?: Garment; unit: Unit; onDone: (g: Garment) => void }) {
  const { save, run, busy, problem, setProblem, clash, keepMine, keepNewer } = useVersioned<Garment>();
  const [category, setCategory] = useState<CategoryId>(g?.category ?? 'tshirt');
  const [draft, setDraft] = useState<Draft>();
  const shown = (key: string) => {
    const m = g?.measurements.find((x) => x.field === key);
    return m ? formatNumber(m.cm, unit) : '';
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    const measurements: NonNullable<Draft['measurements']> = {};
    for (const { key, label } of CATEGORIES[category].fields) {
      const text = f[`m-${key}`];
      const before = g?.measurements.find((x) => x.field === key);
      if (!text) continue;
      // A number you did not touch keeps its own unit, method and source.
      if (before && text === shown(key)) {
        const { field: _f, label: _l, cm: _cm, ...kept } = before;
        measurements[key] = kept;
        continue;
      }
      const value = parseLength(text);
      if (!value) return setProblem(`${label}: “${text}” is not a length. Use a number such as 52 or 20 1/2.`);
      measurements[key] = { originalValue: value.value, originalUnit: value.unit ?? unit, washState: f.washState, source: 'Own tape measure' };
    }
    const next = {
      name: f.name, brand: f.brand, reference: f.reference, labelSize: f.labelSize, category, colour: f.colour, composition: f.composition, stretch: f.stretch, cut: f.cut, hemType: f.hemType,
      washState: f.washState, isReference: f.isReference === 'on', overall: readOverall(f.overall), feedback: readRatings(f), notes: f.notes, measurements,
    } as Draft;
    setDraft(next);
    if (g) void save(g.version, (version) => api('PATCH /garments/:id', { ...next, version }, { id: g.id }), onDone);
    else void run(async () => onDone(await api('POST /garments', next, {}, { key: crypto.randomUUID() })));
  };
  return (
    <form className="form" onSubmit={submit}>
      <div className="fields">
        <Field full label="Name" name="name" required maxLength={120} defaultValue={g?.name} placeholder="Heavy navy tee" />
        <Select label="Type" name="category" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)} options={TYPES} />
        <Field label="Brand" name="brand" maxLength={80} defaultValue={g?.brand} />
        <Field label="Size on the label" name="labelSize" maxLength={30} defaultValue={g?.labelSize} />
        <Field label="Color" name="colour" maxLength={80} defaultValue={g?.colour} />
        <Field label="Fabric" name="composition" maxLength={200} defaultValue={g?.composition} placeholder="100% cotton" />
        <Select label="Stretch" name="stretch" defaultValue={g?.stretch ?? 'unknown'} options={STRETCHES} />
        <Select label="Hem" name="hemType" defaultValue={g?.hemType ?? 'unknown'} options={HEMS} />
        <Select label="Cut" name="cut" defaultValue={g?.cut ?? 'standard'} options={CUTS} />
        <Field label="Washed" name="washState" maxLength={80} defaultValue={g?.washState} placeholder="Twice, cold" />
        <Field label="Style number" name="reference" maxLength={120} defaultValue={g?.reference} />
      </div>
      <fieldset className="group">
        <legend>Laid flat and at rest, in {unit === 'cm' ? 'centimeters' : 'inches'}</legend>
        <div className="fields">{CATEGORIES[category].fields.map((x) => <Field key={x.key} label={x.label} hint={x.how} name={`m-${x.key}`} inputMode="decimal" defaultValue={shown(x.key)} />)}</div>
      </fieldset>
      <RatingFields value={g?.feedback} legend="How each part feels" />
      <div className="fields">
        <Field label="Overall, out of 10" name="overall" type="number" min={0} max={10} step={0.1} defaultValue={g?.overall ?? ''} />
        <Area label="Notes" name="notes" maxLength={4000} rows={3} defaultValue={g?.notes} />
      </div>
      <Check name="isReference" defaultChecked={g?.isReference ?? true}>Hold new pieces against this one</Check>
      <button className="button" disabled={busy}>{g ? 'Save the changes' : 'Add it to the wardrobe'}</button>
      {clash && draft && <Clash busy={busy} onMine={keepMine} onNewer={keepNewer} rows={[
        { label: 'Name', mine: draft.name, newer: clash.name }, { label: 'Size on the label', mine: draft.labelSize ?? '', newer: clash.labelSize }, { label: 'Fabric', mine: draft.composition ?? '', newer: clash.composition },
        { label: 'Notes', mine: draft.notes ?? '', newer: clash.notes }, { label: 'Washed', mine: draft.washState ?? '', newer: clash.washState },
        { label: 'Measurements', mine: CATEGORIES[category].fields.filter((x) => draft.measurements?.[x.key]).map((x) => `${x.label} ${draft.measurements![x.key]!.originalValue}`).join(', '), newer: measured(clash.measurements, unit) },
      ]} />}
      <Problem text={problem} />
    </form>
  );
}
