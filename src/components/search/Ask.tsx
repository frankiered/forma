'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Problem } from '@/components/ui/State';
import { api, remember, useApi, usePreferences, useTask } from '@/lib/data';
import { firstLink } from '@/lib/links';
import { useTyped } from '@/lib/useTyped';
import { describe, FilterFields, NO_FILTERS, type Filters } from './Filters';

/** One field for both: a link is read as a piece, anything else is a search. */
export function Ask({ text: before = '', filters: given, again }: { text?: string; filters?: Filters; again?: boolean }) {
  const router = useRouter();
  const { run, busy, problem, setProblem } = useTask();
  const preferences = usePreferences();
  const { data: stores } = useApi('GET /stores', {}, {});
  const { text, setText, field } = useTyped(before);
  const [own, setOwn] = useState<Filters | undefined>(given);
  const [open, setOpen] = useState(false);
  const filters = own ?? { ...NO_FILTERS, currency: preferences?.currency ?? 'USD' };
  const link = firstLink(text);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 2) return setProblem('Paste a link to one piece, or describe it: navy cotton tee, straight hem.');
    void run(async () => {
      if (link) return router.push(`/reading/${(await api('POST /imports', { url: link, via: 'paste' }, {}, { key: crypto.randomUUID() })).id}`);
      const state = await api('POST /search', { text: text.trim(), filters }, {}, { key: crypto.randomUUID() });
      remember('GET /search/:id', {}, { id: state.job.id }, state);
      router.push(`/search/${state.job.id}`);
    });
  };
  return (
    <form className="ask" onSubmit={submit} role="search">
      {again ? <label className="hidden" htmlFor="ask">Your request</label> : <h1><label htmlFor="ask">Paste a link, or say what you want</label></h1>}
      <div className="ask-line">
        <input ref={field} id="ask" name="text" type="text" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} autoComplete="off" autoCapitalize="none" enterKeyHint="go" />
        <button className="button" disabled={busy}>{busy ? 'One moment' : link ? 'Read it' : again ? 'Search again' : 'Search'}</button>
      </div>
      <Problem text={problem} />
      <div className="ask-more">
        <button type="button" className="plain" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)}>{open ? 'Fold the filters' : 'Filters'}</button>
        <span className="soft">{describe(filters, stores?.items)}</span>
      </div>
      {open && <FilterFields value={filters} onChange={setOwn} />}
    </form>
  );
}
