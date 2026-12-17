'use client';

import { useState } from 'react';
import type { Input, Store } from '@/contract/v1';
import { HEM } from '@/domain/words';
import { Check, Choice, Field, Select } from '@/components/ui/Field';
import { useApi } from '@/lib/data';

export type Filters = Required<NonNullable<Input<'POST /search'>['filters']>>;
export const NO_FILTERS: Filters = { brand: '', colour: '', composition: '', hem: '', size: '', maxPrice: '', currency: 'USD', inStockOnly: false, condition: 'any', stores: [] };
const MONEY = ['USD', 'EUR', 'GBP', 'CAD', 'MXN'] as const;

/** The filters in one sentence, so a folded panel hides nothing. */
export function describe(f: Filters, stores: Pick<Store, 'id' | 'name'>[] = []): string {
  const named = f.stores.map((id) => stores.find((s) => s.id === id)?.name ?? id);
  const parts = [
    { new: 'New pieces', used: 'Used pieces', any: 'New and used' }[f.condition], f.brand, f.colour, f.composition, f.hem && `${HEM[f.hem].toLowerCase()} hem`, f.size && `size ${f.size}`, f.maxPrice && `up to ${f.maxPrice} ${f.currency}`, f.inStockOnly && 'in stock',
    named.length > 2 ? `at ${named.length} stores` : named.length ? `at ${named.join(' and ')}` : 'any store',
  ];
  return parts.filter(Boolean).join(', ');
}

export function FilterFields({ value: f, onChange }: { value: Filters; onChange: (f: Filters) => void }) {
  const { data } = useApi('GET /stores', {}, {});
  const [find, setFind] = useState('');
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...f, [key]: value });
  const text = (key: 'brand' | 'colour' | 'composition' | 'size' | 'maxPrice') => ({ value: f[key], onChange: (e: { target: { value: string } }) => set(key, e.target.value) });
  const stores = (data?.items ?? []).filter((s) => s.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div className="filters" id="filters">
      <Choice legend="Condition" hideLegend name="condition" value={f.condition} onChange={(v) => set('condition', v)} options={[{ value: 'any', label: 'New and used' }, { value: 'new', label: 'New' }, { value: 'used', label: 'Used' }]} />
      <div className="fields">
        <Field label="Color" maxLength={40} {...text('colour')} />
        <Field label="Size" maxLength={20} {...text('size')} />
        <Field label="Fabric" maxLength={60} {...text('composition')} />
        <Field label="Brand" maxLength={60} {...text('brand')} />
        <Select label="Hem" value={f.hem} onChange={(e) => set('hem', e.target.value as Filters['hem'])} options={[['', 'Any hem'], ['straight', 'Straight'], ['curved', 'Curved'], ['split', 'Split']]} />
        <Field label="Most you would pay" inputMode="decimal" maxLength={12} {...text('maxPrice')} />
        <Select label="Currency" value={f.currency} onChange={(e) => set('currency', e.target.value)} options={MONEY.map((c) => [c, c] as const)} />
      </div>
      <Check checked={f.inStockOnly} onChange={(e) => set('inStockOnly', e.target.checked)}>Only show sizes in stock</Check>
      <fieldset>
        <legend className="small">Stores. {f.stores.length ? `${f.stores.length} chosen.` : 'All of them, unless you choose some.'}</legend>
        <Field label="Find a store" type="search" value={find} onChange={(e) => setFind(e.target.value)} />
        <div className="store-list" tabIndex={0} role="group" aria-label="Stores">
          {stores.map((s) => <Check key={s.id} checked={f.stores.includes(s.id)} onChange={(e) => set('stores', e.target.checked ? [...f.stores, s.id] : f.stores.filter((x) => x !== s.id))}>{s.name}</Check>)}
          {data && !stores.length && <p className="small soft">No store has that name.</p>}
        </div>
        {f.stores.length > 0 && <button type="button" className="plain" onClick={() => set('stores', [])}>Use all stores again</button>}
      </fieldset>
      <button type="button" className="plain" onClick={() => onChange({ ...NO_FILTERS, currency: f.currency })}>Clear every filter</button>
    </div>
  );
}
