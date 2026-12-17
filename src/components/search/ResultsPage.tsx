'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { Loading, State, Trouble } from '@/components/ui/State';
import type { SearchHit, SearchState } from '@/contract/v1';
import { api, isActive, useApi, usePoll, useTask } from '@/lib/data';
import { checkedSince } from '@/lib/when';
import { steady } from '@/lib/steady';
import { inAddress, picks, viewIn, type View } from '@/lib/view';
import { Ask } from './Ask';
import { describe, type Filters } from './Filters';
import { HitLook } from './HitLook';
import { Narrow } from './Narrow';

const Group = ({ title, about, hits, scored }: { title: string; about: string; hits: SearchHit[]; scored: boolean }) => (hits.length === 0 ? null : (
  <section className="home-part">
    <div className="part-head"><h2>{title}</h2><span className="small soft">{about}</span></div>
    <div className="catalog four">{hits.map((h) => <HitLook key={h.url} hit={h} scored={scored} />)}</div>
  </section>
));

const PAGE = 60;
const MOST = 960;
const IN_ORDER = { price_up: 'Lowest price first', price_down: 'Highest price first', brand: 'By brand' } as const;

export function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const query = useSearchParams();
  const view = viewIn(query);
  const { data: fresh, error, reload } = useApi('GET /search/:id', view, { id });
  // While another order or choice is on its way, what was there stays on the page.
  const last = useRef<{ id: string; data: SearchState } | null>(null);
  if (fresh) last.current = { id, data: fresh };
  const data = fresh ?? (last.current?.id === id ? last.current.data : undefined);
  const { data: history } = useApi('GET /searches', {}, {});
  const { data: stores } = useApi('GET /stores', {}, {});
  const { run, busy } = useTask();
  const [changing, setChanging] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const setView = (next: View) => {
    setOrder([]);
    window.history.replaceState(null, '', `${location.pathname}${inAddress(next)}`);
  };
  const active = isActive(data?.job);
  usePoll(active, reload);
  const text = history?.items.find((s) => s.id === id)?.text ?? '';
  if (!data) return <div className="page"><h1 className="hidden">Results</h1>{error ? <Trouble error={error} retry={() => void reload()}><Link className="plain" href="/">Start a new search</Link></Trouble> : <Loading what="Opening this search" />}</div>;

  // A piece can be saved already and found again. It is shown once, with what is known about it.
  const ranked = [...data.saved, ...data.live.filter((h) => !data.saved.some((s) => s.url === h.url))];
  const sort = view.sort && view.sort !== 'best' ? view.sort : null;
  // Prices in a line are only useful in their order, so there newcomers take their place at once.
  const all = sort ? ranked : steady(order, ranked);
  const asked = ranked.map((h) => h.url);
  if (!sort && fresh && all.some((h, i) => h.url !== order[i])) setOrder(all.map((h) => h.url));
  const scored = data.understood.category === 'tshirt';
  const sure = all.filter((h) => h.match === 'confirmed');
  const maybe = all.filter((h) => h.match === 'possible');
  const { category: _category, fitWords: _fitWords, ...filters } = data.understood;
  const found = data.found === 1 ? 'One piece' : `${data.found.toLocaleString('en-US')} pieces`;
  const narrowed = picks(view, data.facets, data.understood.currency).length > 0;
  const shown = narrowed ? `${data.total.toLocaleString('en-US')} of ${found.toLowerCase()}` : found;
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
      <div className="stack found" aria-live="polite">
        {active ? <><p className="small">{data.job.message}. {shown} so far.</p><div className="thread" /></> : <p className="small soft">{data.job.status === 'cancelled' ? `Stopped. ${shown} before that.` : data.job.status === 'failed' ? data.job.message : all.length ? `${shown}. ${checkedSince(all.map((h) => h.checkedAt))}` : ''}{data.messages.map((m) => ` ${m}`)}</p>}
      </div>
      {data.found > 1 && <Narrow view={view} onChange={setView} state={data} />}
      {!active && all.some((h, i) => h.url !== asked[i]) && <p className="best-first"><button type="button" className="plain" onClick={() => setOrder(asked)}>Put the best matches first</button></p>}
      <div aria-busy={!fresh}>
        {sort ? <Group title={IN_ORDER[sort]} about="Other kinds of pieces and sold out ones come last." hits={all} scored={scored} /> : (
          <>
            <Group title="Matches every filter" about="As the shops describe them." hits={sure} scored={scored} />
            <Group title="Might match" about="Something you asked for is not confirmed." hits={maybe} scored={scored} />
          </>
        )}
      </div>
      {data.total > all.length && all.length > 0 && all.length < MOST && <p className="more"><button type="button" className="button quiet" disabled={!fresh} onClick={() => window.history.replaceState(null, '', `${location.pathname}${inAddress({ ...view, limit: String(Math.min(MOST, Number(view.limit ?? PAGE) + PAGE)) })}`)}>{fresh ? `Show ${Math.min(PAGE, data.total - all.length)} more` : 'One moment'}</button><span className="small soft">{all.length} of {data.total.toLocaleString('en-US')} shown</span></p>}
      {!all.length && narrowed && data.found > 0 && <State title="Nothing is left with these filters" actions={<button type="button" className="button quiet" onClick={() => setView({ sort: view.sort })}>Clear all filters</button>}>{found} {data.found === 1 ? 'was' : 'were'} found. Take a filter away to see {data.found === 1 ? 'it' : 'some of them'} again.</State>}
      {!active && !all.length && !data.found && <State title="Nothing matched" actions={<button type="button" className="button quiet" onClick={() => setChanging(true)}>Change the request</button>}>No shop that may be read had a piece like this. Try fewer words, or look in the stores below yourself.</State>}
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
