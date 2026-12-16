'use client';

import Link from 'next/link';
import { Loading, Trouble } from '@/components/ui/State';
import { host } from '@/domain/words';
import { useApi } from '@/lib/data';
import { SubPage } from './SubPage';

export function AssistantsPage() {
  const { data, error, reload } = useApi('GET /ai', {}, {});
  return (
    <SubPage title="AI connections" lead="Claude and ChatGPT can look for facts that a shop hides well. You carry the question over and bring the answer back. Forma checks it and adds nothing without you.">
      {!data && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening the list" />)}
      <div className="providers">{data?.items.map((p) => (
        <section key={p.id} className="stack wide" aria-labelledby={p.id}>
          <h2 id={p.id}>{p.name}</h2>
          <div className="stack">
            <h3>{p.manual.label}</h3>
            <p>Forma writes the request. You paste it into your own {p.name} chat, and paste the answer back here. It uses the account you already have.</p>
            <Link className="button" href={`/profile/assistants/ask?with=${p.id}`}>Write a request for {p.name}</Link>
          </div>
          <div className="stack close">
            <h3>Automatic access is {p.automatic.available ? 'available' : 'off'}</h3>
            <p className="small">{p.automatic.reason}</p>
            <p className="small"><a href={p.automatic.readMore} target="_blank" rel="noopener noreferrer">Read more at {host(p.automatic.readMore)}</a></p>
          </div>
        </section>
      ))}</div>
      <section className="part stack">
        <h2>What a chat gets to see</h2>
        <p>The links, the names of the pieces, and which facts are missing. Never your measurements, your wardrobe, your photos, your notes or your address.</p>
      </section>
    </SubPage>
  );
}
