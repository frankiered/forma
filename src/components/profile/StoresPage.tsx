'use client';

import { useState } from 'react';
import { Choice } from '@/components/ui/Field';
import { Loading, Trouble } from '@/components/ui/State';
import type { Store } from '@/contract/v1';
import { day, host } from '@/domain/words';
import { useApi } from '@/lib/data';
import { SubPage } from './SubPage';

type Status = Store['capabilities']['import']['status'];
const STATUS: Record<Status, string> = { verified: 'Works', partial: 'Partly', blocked: 'Refused', unavailable: 'Not published', untested: 'Not tried yet' };
const TONES: Record<Status, string> = { verified: 'works', partial: 'care', blocked: 'care', unavailable: 'soft', untested: 'soft' };
const CAN = [['import', 'Reading a page'], ['discovery', 'Finding pieces'], ['sizes', 'Sizes'], ['availability', 'Stock'], ['measurements', 'Garment measurements']] as const;
const GROUPS: Record<Store['group'], string> = { core: 'First choice', premium: 'Finer shops', multibrand: 'Many brands', everyday: 'Everyday', resale: 'Second hand' };

function Shop({ store: s }: { store: Store }) {
  return (
    <details className="shop">
      <summary><h3>{s.name}</h3><span className={`small ${TONES[s.capabilities.import.status]}`}>Pages: {STATUS[s.capabilities.import.status].toLowerCase()}</span><span className={`small ${TONES[s.capabilities.discovery.status]}`}>Search: {STATUS[s.capabilities.discovery.status].toLowerCase()}</span></summary>
      <dl className="facts-list">{CAN.map(([key, label]) => {
        const c = s.capabilities[key];
        return <div key={key}><dt>{label}</dt><dd><span className={TONES[c.status]}>{STATUS[c.status]}.</span> {c.note}<span className="fine soft">{c.checkedAt ? `Checked on ${day(c.checkedAt)}` : 'Never checked against the live shop'}</span></dd></div>;
      })}</dl>
      <p className="inline-links small"><a href={s.home} target="_blank" rel="noopener noreferrer">{host(s.home)}</a>{s.searchUrl && <span className="soft">Its own search can be opened from your results.</span>}</p>
    </details>
  );
}

export function StoresPage() {
  const { data, error, reload } = useApi('GET /stores', {}, {});
  const [shown, setShown] = useState<Status | 'all'>('all');
  const count = (status: Status) => data?.items.filter((s) => s.capabilities.import.status === status).length ?? 0;
  const present = (Object.keys(STATUS) as Status[]).filter(count);
  const items = data?.items.filter((s) => shown === 'all' || s.capabilities.import.status === shown) ?? [];
  return (
    <SubPage title="Stores" lead={data ? `What each of the ${data.items.length} shops allows, as it was last checked. Forma keeps to it, and says so when it has not looked yet.` : undefined}>
      {!data && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening the list of stores" />)}
      {data && (
        <>
          <Choice legend="Reading a page" name="status" value={shown} onChange={setShown} options={[{ value: 'all', label: `All, ${data.items.length}` }, ...present.map((s) => ({ value: s, label: `${STATUS[s]}, ${count(s)}` }))]} />
          <div className="shops">{(Object.keys(GROUPS) as Store['group'][]).filter((g) => items.some((s) => s.group === g)).map((g) => (
            <section key={g}><h2>{GROUPS[g]}</h2><div>{items.filter((s) => s.group === g).map((s) => <Shop key={s.id} store={s} />)}</div></section>
          ))}</div>
        </>
      )}
    </SubPage>
  );
}
