'use client';

import { useId, useState } from 'react';
import { Check, Choice, Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import type { SearchState } from '@/contract/v1';
import { flip, has, picks, type Lists, type View } from '@/lib/view';

export const ORDER = { best: 'Best match', fit: 'Best fit', price_up: 'Lowest price', price_down: 'Highest price', brand: 'Brand, A to Z' } as const;
type Order = keyof typeof ORDER;
interface Props { view: View; onChange: (view: View) => void; state: SearchState }
const pieces = (n: number) => (n === 1 ? 'one piece' : `${n.toLocaleString('en-US')} pieces`);
/** Any other choice shows another list, so it starts at its top. */
const use = ({ view, onChange }: Props) => (change: View) => onChange({ ...view, limit: undefined, ...change });

/** Order and choices for what was found, in one line above the pictures. */
export function Narrow(props: Props) {
  const { view, state } = props;
  const [open, setOpen] = useState(false);
  const change = use(props);
  const on = picks(view, state.facets, state.understood.currency);
  return (
    <div className="order">
      <div className="order-line">
        <label className="sort"><span>Sort by</span><select value={view.sort ?? 'best'} onChange={(e) => change({ sort: e.target.value === 'best' ? undefined : (e.target.value as Order) })}>{Object.entries(ORDER).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
        <button type="button" className="button quiet" aria-haspopup="dialog" onClick={() => setOpen(true)}>Filter{on.length > 0 && `, ${on.length} on`}</button>
        {state.facets.likely > 0 && view.likely !== 'true' && <button type="button" className="plain" onClick={() => change({ likely: 'true' })}>Only what likely fits</button>}
        {state.facets.mySize > 0 && view.mySize !== 'true' && <button type="button" className="plain" onClick={() => change({ mySize: 'true' })}>Only my size</button>}
      </div>
      {on.length > 0 && (
        <ul className="chosen" aria-label="Filters that are on">
          {on.map((p) => <li key={p.label}><button type="button" onClick={() => props.onChange(p.without)} aria-label={`Remove ${p.label}`}>{p.label}<span aria-hidden="true">×</span></button></li>)}
          <li><button type="button" className="plain" onClick={() => props.onChange({ sort: view.sort })}>Clear all</button></li>
        </ul>
      )}
      {open && <Choices {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Choices({ onClose, ...props }: Props & { onClose: () => void }) {
  const { view, state: { facets: f, total, understood } } = props;
  const change = use(props);
  const conditions = f.conditions.map((c) => `${c.count} ${c.label.toLowerCase()}`).join(', ');
  return (
    <Sheet title="Filter" onClose={onClose} className="filter-sheet">
      <div className="filter-parts">
        <div>
          <Choice legend="Condition" name="shown-condition" value={view.condition ?? 'any'} onChange={(v) => change({ condition: v === 'any' ? undefined : v })} options={[{ value: 'any', label: 'New and used' }, { value: 'new', label: 'New' }, { value: 'used', label: 'Used' }]} />
          {conditions && <p className="small soft">{conditions}.</p>}
        </div>
        <div>
          {(f.likely > 0 || view.likely === 'true') && <Check checked={view.likely === 'true'} onChange={(e) => change({ likely: e.target.checked ? 'true' : undefined })}>Likely fits me <Count n={f.likely} /></Check>}
          {(f.mySize > 0 || view.mySize === 'true') && <Check checked={view.mySize === 'true'} onChange={(e) => change({ mySize: e.target.checked ? 'true' : undefined })}>In stock in my size <Count n={f.mySize} /></Check>}
          <Check checked={view.inStock === 'true'} onChange={(e) => change({ inStock: e.target.checked ? 'true' : undefined })}>In stock <Count n={f.inStock} /></Check>
        </div>
        <Price {...props} currency={understood.currency} />
        {f.sizes.length > 0 && (
          <fieldset>
            <legend className="small">Size</legend>
            <div className="choices">{f.sizes.map((s) => <label key={s.value} className="choice"><input type="checkbox" checked={has(view.sizes, s.value)} onChange={() => change({ sizes: flip(view.sizes, s.value) || undefined })} /><span>{s.label}</span></label>)}</div>
          </fieldset>
        )}
        <Several {...props} of="colours" title="Color" />
        <Several {...props} of="brands" title="Brand" />
        <Several {...props} of="stores" title="Store" />
      </div>
      <div className="filter-end">
        <button type="button" className="button" onClick={onClose} disabled={!total}>{total ? `Show ${pieces(total)}` : 'Nothing left to show'}</button>
        <button type="button" className="plain" onClick={() => props.onChange({ sort: view.sort })}>Clear all</button>
      </div>
    </Sheet>
  );
}
const Count = ({ n }: { n: number }) => <span className="soft figures">({n.toLocaleString('en-US')})</span>;

/** A price counts once it is complete, on leaving the field or with Enter, or the list would jump with every digit. */
function Price({ currency, ...props }: Props & { currency: string }) {
  const { view, state: { facets: { price } } } = props;
  const change = use(props);
  const field = (key: 'min' | 'max', label: string, hint: number | null) => {
    const take = (text: string) => {
      const digits = text.replace(/[.,]\d{1,2}$/, '').replace(/\D/g, '').slice(0, 6);
      if (digits !== (view[key] ?? '')) change({ [key]: digits || undefined });
    };
    return <Field key={`${key}${view[key] ?? ''}`} label={label} inputMode="numeric" maxLength={9} defaultValue={view[key] ?? ''} placeholder={hint === null ? undefined : String(key === 'min' ? Math.floor(hint) : Math.ceil(hint))} onBlur={(e) => take(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') take(e.currentTarget.value); }} />;
  };
  return <fieldset><legend className="small">Price in {currency}</legend><div className="price-fields">{field('min', 'From', price.min)}{field('max', 'Up to', price.max)}</div></fieldset>;
}

const FEW = 8;
/** A list to tick. It shows the fullest ones first, and a field to find the rest. */
function Several({ of, title, ...props }: Props & { of: Lists; title: string }) {
  const { view, state } = props;
  const [find, setFind] = useState('');
  const [whole, setWhole] = useState(false);
  const change = use(props);
  const name = useId();
  const all = state.facets[of];
  if (all.length < 2 && !view[of]) return null;
  const wanted = all.filter((x) => x.label.toLowerCase().includes(find.trim().toLowerCase()));
  // What is ticked stays in sight, also when the list is short.
  const shown = whole || find ? wanted : wanted.filter((x, i) => i < FEW || has(view[of], x.value));
  return (
    <fieldset aria-labelledby={name}>
      <legend id={name} className="small">{title}</legend>
      {whole && all.length > 2 * FEW && <Field label={`Find a ${title.toLowerCase()}`} type="search" value={find} onChange={(e) => setFind(e.target.value)} />}
      <div className="ticks">{shown.map((x) => <Check key={x.value} checked={has(view[of], x.value)} onChange={() => change({ [of]: flip(view[of], x.value) || undefined })}>{x.label} <Count n={x.count} /></Check>)}</div>
      {!shown.length && <p className="small soft">Nothing here has that name.</p>}
      {all.length > FEW && <button type="button" className="plain" aria-expanded={whole} onClick={() => { setWhole(!whole); setFind(''); }}>{whole ? 'Show fewer' : `Show all ${all.length}`}</button>}
    </fieldset>
  );
}
