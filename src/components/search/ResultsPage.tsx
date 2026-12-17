'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Loading, State, Trouble } from '@/components/ui/State';
import type { SearchHit } from '@/contract/v1';
import { api, isActive, useApi, usePoll, useTask } from '@/lib/data';
import { steady } from '@/lib/steady';
import { Ask } from './Ask';
import { describe, type Filters } from './Filters';
import { HitLook } from './HitLook';

const Group = ({ title, about, hits }: { title: string; about: string; hits: SearchHit[] }) => (hits.length === 0 ? null : (
  <section className="home-part">
    <div className="part-head"><h2>{title}</h2><span className="small soft">{about}</span></div>
    <div className="catalog four">{hits.map((h) => <HitLook key={h.url} hit={h} />)}</div>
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
  const tees = data.understood.category === 'tshirt';
  const sure = all.filter((h) => h.match === 'confirmed');
  const maybe = all.filter((h) => h.match === 'possible');
  const { category: _category, fitWords: _fitWords, ...filters } = data.understood;
  const found = all.length === 1 ? 'One piece read so far' : `${all.length} pieces read so far`;
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="request">{text || 'Your search'}</h1>
        <div className="row">
          <button type="button" className="plain" aria-expanded={changing} onClick={() => setChanging(!changing)}>{changing ? 'Leave it as it is' : 'Change the request'}</button>
          {tees && active && <button type="button" className="plain" disabled={busy} onClick={() => void run(async () => { await api('POST /jobs/:id/cancel', {}, { id: data.job.id }); await reload(); })}>Stop searching</button>}
        </div>
        <p className="lead small">{describe(filters as Filters, stores?.items)}.</p>
      </div>
      {changing && <Ask key={id} again text={text} filters={filters as Filters} />}
      <div className="stack" aria-live="polite">
        {!tees ? null : active ? <><p className="small">{data.job.message}. {found}.</p><div className="thread" /></> : <p className="small soft">{data.job.status === 'cancelled' ? `Stopped. ${found.replace(' so far', ' before that')}.` : data.job.status === 'failed' ? data.job.message : all.length ? `${all.length} ${all.length === 1 ? 'piece' : 'pieces'}, each read at the shop before it was shown.` : ''}</p>}
      </div>
      {!tees && (
        <section className="elsewhere" aria-labelledby="stores">
          {data.messages.map((m) => <p key={m} className="answer">{m}</p>)}
          {data.openAtStore.length > 0 && <><h2 id="stores" className="hidden">Search at the stores</h2><ul className="doors">{data.openAtStore.map((s) => <li key={s.store.id}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.store.name}</a></li>)}</ul></>}
          <p className="small soft">Each one opens the store’s own search for these words, in a new tab. <Link href="/help/sharing">How to share a piece with Forma</Link></p>
        </section>
      )}
      {!active && all.some((h, i) => h.url !== asked[i]) && <p className="best-first"><button type="button" className="plain" onClick={() => setOrder(asked)}>Put the best matches first</button></p>}
      <Group title="Matches every filter" about="Each one was read and checked." hits={sure} />
      <Group title="Might match" about="Something you asked for is not confirmed." hits={maybe} />
      {tees && !active && !all.length && <State title="Nothing matched" actions={<button type="button" className="button quiet" onClick={() => setChanging(true)}>Change the request</button>}>No shop that may be read had a piece like this. Try fewer words, allow used pieces, or look in the stores below yourself.</State>}
      {data.unverified.length > 0 && (
        <section className="home-part">
          <div className="part-head"><h2>Links nobody could check</h2><span className="small soft">Not results. Open them yourself and judge.</span></div>
          <ul className="lines">{data.unverified.map((u) => (
            <li key={u.url}><span className="what">{u.title}<br /><span className="small">{u.reason}</span></span><a href={u.url} target="_blank" rel="noopener noreferrer">Open{u.store ? ` at ${u.store.name}` : ' the page'}</a></li>
          ))}</ul>
        </section>
      )}
      {tees && data.openAtStore.length > 0 && (
        <section className="home-part">
          <div className="part-head"><h2>Look in the stores yourself</h2><span className="small soft">Opens the store’s own search for these words.</span></div>
          <p className="inline-links">{data.openAtStore.map((s) => <a key={s.store.id} href={s.url} target="_blank" rel="noopener noreferrer">{s.store.name}</a>)}</p>
        </section>
      )}
      {tees && data.messages.map((m) => <p key={m} className="small soft home-part">{m}</p>)}
    </div>
  );
}
