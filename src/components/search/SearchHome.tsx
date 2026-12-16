'use client';

import Link from 'next/link';
import { SavedLook } from '@/components/saved/SavedLook';
import { Loading, State, Trouble } from '@/components/ui/State';
import { api, remember, useApi, usePoll, useTask } from '@/lib/data';
import { useSaved } from '@/lib/offline/saved';
import { day } from '@/domain/words';
import { Ask } from './Ask';

/** Pages still being read, so closing one loses nothing. */
function BeingRead() {
  const { data, reload } = useApi('GET /jobs', { active: 'true' }, {});
  const jobs = data?.items.filter((j) => j.kind === 'import') ?? [];
  usePoll(jobs.length > 0, reload);
  if (!jobs.length) return null;
  return (
    <section className="home-part" aria-label="Being read now">
      <ul className="lines">{jobs.map((j) => <li key={j.id}><span className="what">{j.message}</span><Link href={`/reading/${j.id}`}>See how it goes</Link></li>)}</ul>
    </section>
  );
}

function Earlier() {
  const { data } = useApi('GET /searches', {}, {});
  const { run, busy } = useTask();
  if (!data?.items.length) return null;
  return (
    <section className="home-part">
      <div className="part-head"><h2>Earlier searches</h2>
        <button type="button" className="plain" disabled={busy} onClick={() => void run(async () => { await api('DELETE /searches', {}, {}); remember('GET /searches', {}, {}, { items: [] }); })}>Forget them</button>
      </div>
      <ul className="lines">{data.items.slice(0, 5).map((s) => <li key={s.id}><Link className="what" href={`/search/${s.id}`}>{s.text}</Link><span className="small soft">{day(s.createdAt)}</span></li>)}</ul>
    </section>
  );
}

export function SearchHome() {
  const { items, error, reload } = useSaved();
  return (
    <div className="page">
      <Ask />
      <BeingRead />
      <section className="home-part">
        <div className="part-head"><h2>Saved</h2>{!!items?.length && <Link className="small" href="/saved">See all {items.length}</Link>}</div>
        {items?.length ? <div className="lookbook rail">{items.slice(0, 6).map((s, i) => <SavedLook key={s.id} item={s} eager={i === 0} />)}</div>
          : items ? <State title="Nothing saved yet" actions={<><Link className="button quiet" href="/help/sharing">How to send a page</Link><Link className="plain" href="/products/new">Type in a piece</Link></>}>Copy a link from a shop and paste it above. Forma reads the size table and tells you which size to take.</State>
          : error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening your saved pieces" />}
      </section>
      <Earlier />
    </div>
  );
}
