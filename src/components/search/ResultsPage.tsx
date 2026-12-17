'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Loading, State, Trouble } from '@/components/ui/State';
import type { SearchHit } from '@/contract/v1';
import { api, isActive, useApi, usePoll, useTask } from '@/lib/data';
import { checkedSince } from '@/lib/when';
import { steady } from '@/lib/steady';
import { Ask } from './Ask';
import { describe, type Filters } from './Filters';
import { HitLook } from './HitLook';

const Group = ({ title, about, hits, scored }: { title: string; about: string; hits: SearchHit[]; scored: boolean }) => (hits.length === 0 ? null : (
  <section className="home-part">
    <div className="part-head"><h2>{title}</h2><span className="small soft">{about}</span></div>
    <div className="catalog four">{hits.map((h) => <HitLook key={h.url} hit={h} scored={scored} />)}</div>
  </section>
));

export function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi('GET /search/:id', {}, { id });
  const { data: history } = useApi('GET /searches', {}, {});
  const { data: stores } = useApi('GET /stores', {}, {});
  const { run, busy } = useTask();
  const [changing, setChanging] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const active = isActive(data?.job);
  usePoll(active, reload);
  const text = history?.items.find((s) => s.id === id)?.text ?? '';
  if (!data) return <div className="page"><h1 className="hidden">Results</h1>{error ? <Trouble error={error} retry={() => void reload()}><Link className="plain" href="/">Start a new search</Link></Trouble> : <Loading what="Opening this search" />}</div>;

  // A piece can be saved already and found again. It is shown once, with what is known about it.
  const ranked = [...data.saved, ...data.live.filter((h) => !data.saved.some((s) => s.url === h.url))];
  const all = steady(order, ranked);
  const asked = ranked.map((h) => h.url);
  if (all.some((h, i) => h.url !== order[i])) setOrder(all.map((h) => h.url));
  const scored = data.understood.category === 'tshirt';
  const sure = all.filter((h) => h.match === 'confirmed');
  const maybe = all.filter((h) => h.match === 'possible');
  const { category: _category, fitWords: _fitWords, ...filters } = data.understood;
  const found = all.length === 1 ? 'One piece' : `${all.length} pieces`;
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="request">{text || 'Your search'}</h1>
        <div className="row">
          <button type="button" className="plain" aria-expanded={changing} onClick={() => setChanging(!changing)}>{changing ? 'Leave it as it is' : 'Change the request'}</button>
          {active && <button type="button" className="plain" disabled={busy} onClick={() => void run(async () => { await api('POST /jobs/:id/cancel', {}, { id: data.job.id }); await reload(); })}>Stop searching</button>}
        </div>
        <p className="lead small">{describe(filters as Filters, stores?.items)}.</p>
      </div>
      {changing && <Ask key={id} again text={text} filters={filters as Filters} />}
      <div className="stack" aria-live="polite">
        {active ? <><p className="small">{data.job.message}. {found} so far.</p><div className="thread" /></> : <p className="small soft">{data.job.status === 'cancelled' ? `Stopped. ${found} before that.` : data.job.status === 'failed' ? data.job.message : all.length ? `${found}. ${checkedSince(all.map((h) => h.checkedAt))}` : ''}</p>}
        {data.messages.length > 0 && <p className="small soft">{data.messages.join(' ')}</p>}
      </div>
      {!active && all.some((h, i) => h.url !== asked[i]) && <p className="best-first"><button type="button" className="plain" onClick={() => setOrder(asked)}>Put the best matches first</button></p>}
      <Group title="Matches every filter" about="As the shops describe them." hits={sure} scored={scored} />
      <Group title="Might match" about="Something you asked for is not confirmed." hits={maybe} scored={scored} />
      {!active && !all.length && <State title="Nothing matched" actions={<button type="button" className="button quiet" onClick={() => setChanging(true)}>Change the request</button>}>No shop that may be read had a piece like this. Try fewer words, allow used pieces, or look in the stores below yourself.</State>}
      {data.unverified.length > 0 && (
        <section className="home-part">
          <div className="part-head"><h2>Links nobody could check</h2><span className="small soft">Not results. Open them yourself and judge.</span></div>
          <ul className="lines">{data.unverified.map((u) => (
            <li key={u.url}><span className="what">{u.title}<br /><span className="small">{u.reason}</span></span><a href={u.url} target="_blank" rel="noopener noreferrer">Open{u.store ? ` at ${u.store.name}` : ' the page'}</a></li>
          ))}</ul>
        </section>
      )}
      {data.openAtStore.length > 0 && (
        <section className="home-part">
          <div className="part-head"><h2>Look in the stores yourself</h2><span className="small soft">Opens the store’s own search for these words.</span></div>
          <p className="inline-links">{data.openAtStore.map((s) => <a key={s.store.id} href={s.url} target="_blank" rel="noopener noreferrer">{s.store.name}</a>)}</p>
        </section>
      )}
    </div>
  );
}
