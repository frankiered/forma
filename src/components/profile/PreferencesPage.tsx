'use client';

import { useState, type FormEvent } from 'react';
import { MONEY } from '@/components/product/NewProduct';
import { Clash } from '@/components/ui/Clash';
import { Area, Check, Choice, Field, readForm, Select } from '@/components/ui/Field';
import { Loading, Problem, Said, Trouble } from '@/components/ui/State';
import type { Output } from '@/contract/v1';
import type { Preferences } from '@/domain/schemas';
import { HEM } from '@/domain/words';
import { api, refreshAll, remember, useApi } from '@/lib/data';
import { useVersioned } from '@/lib/useVersioned';
import { SubPage } from './SubPage';

type Kept = Output<'GET /preferences'>;
const LABELS: Record<keyof Preferences, string> = { unit: 'Unit', country: 'Country', currency: 'Currency', priceCap: 'Usual limit', hem: 'Hem you like', brands: 'Brands you like', usualSize: 'Usual size', minimalBranding: 'Little branding', styleGoal: 'What you are after', offline: 'Leave the shops alone' };
const words = (v: unknown): string => (Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v ?? ''));

function Form({ of: p }: { of: Kept }) {
  const { save, busy, problem, setProblem, clash, keepMine, keepNewer } = useVersioned<Kept>();
  const [unit, setUnit] = useState(p.unit);
  const [done, setDone] = useState(false);
  const [mine, setMine] = useState<Preferences>();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    const cap = f.priceCap ? Number(f.priceCap.replace(',', '.')) : null;
    if (cap !== null && !(cap > 0)) return setProblem('Write the limit as a number, such as 120.');
    const next: Preferences = {
      unit, country: (f.country ?? '').toUpperCase(), currency: f.currency!, priceCap: cap, hem: f.hem as Preferences['hem'], usualSize: f.usualSize ?? '', styleGoal: f.styleGoal ?? '',
      brands: (f.brands ?? '').split(',').map((b) => b.trim()).filter(Boolean), minimalBranding: f.minimalBranding === 'on', offline: f.offline === 'on',
    };
    setMine(next);
    void save(p.version, (version) => api('PATCH /preferences', { ...next, version }, {}), (kept) => {
      remember('GET /preferences', {}, {}, kept);
      setUnit(kept.unit);
      setDone(true);
      void refreshAll();
    });
  };
  return (
    <form className="form" onSubmit={submit} onChange={() => setDone(false)}>
      <Choice legend="Show lengths in" name="unit" value={unit} onChange={setUnit} options={[{ value: 'cm', label: 'Centimeters' }, { value: 'in', label: 'Inches' }]} />
      <div className="fields">
        <Field label="Country" hint="Two letters, such as US" name="country" maxLength={2} defaultValue={p.country} />
        <Select label="Currency" name="currency" defaultValue={p.currency} options={MONEY} />
        <Field label="Usual limit" hint="Filled into new searches" name="priceCap" inputMode="decimal" defaultValue={p.priceCap ?? ''} />
        <Field label="Usual size on the label" name="usualSize" maxLength={20} defaultValue={p.usualSize} />
        <Select label="Hem you like" name="hem" defaultValue={p.hem} options={Object.entries(HEM).map(([k, v]) => [k, k === 'unknown' ? 'No preference' : v] as const)} />
        <Field full label="Brands you like" hint="With commas between them. They come first among equal matches." name="brands" defaultValue={p.brands.join(', ')} />
        <Area label="What you are after" hint="A note for yourself. It changes no advice." name="styleGoal" maxLength={600} rows={3} defaultValue={p.styleGoal} />
      </div>
      <div>
        <Check name="minimalBranding" defaultChecked={p.minimalBranding}>I prefer little or no branding. <span className="soft">A reminder only, because shops do not publish this.</span></Check>
        <Check name="offline" defaultChecked={p.offline}>Leave the shops alone. <span className="soft">Nothing is searched or read again until you turn this off.</span></Check>
      </div>
      <div className="row"><button className="button" disabled={busy}>Save preferences</button>{done && <Said>Saved.</Said>}</div>
      {clash && mine && <Clash busy={busy} onMine={keepMine} onNewer={keepNewer} rows={(Object.keys(LABELS) as (keyof Preferences)[]).map((k) => ({ label: LABELS[k], mine: words(mine[k]), newer: words(clash[k]) }))} />}
      <Problem text={problem} />
    </form>
  );
}

export function PreferencesPage() {
  const { data, error, reload } = useApi('GET /preferences', {}, {});
  return (
    <SubPage title="Preferences">
      {data ? <Form key={data.version} of={data} /> : error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening your preferences" />}
    </SubPage>
  );
}
