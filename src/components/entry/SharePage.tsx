'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Loading, Problem, State, Trouble } from '@/components/ui/State';
import { host } from '@/domain/words';
import { api, useApi, useTask } from '@/lib/data';
import { sharedLink } from '@/lib/links';
import { dropLink, heldLink, holdLink } from '@/lib/pending';

/** A link sent from another app. It waits here, through signing in if need be, until you say what to do with it. */
export function SharePage() {
  const router = useRouter();
  const q = useSearchParams();
  const { run, busy, problem } = useTask();
  const { data: me, error, reload } = useApi('GET /me', {}, {});
  const [link, setLink] = useState<string | null>();
  useEffect(() => {
    const sent = sharedLink(new URLSearchParams(q));
    if (sent) holdLink(sent);
    setLink(sent ?? heldLink());
  }, [q]);
  const read = () => link && void run(async () => {
    const job = await api('POST /imports', { url: link, via: 'share' }, {}, { key: crypto.randomUUID() });
    dropLink();
    router.replace(`/reading/${job.id}`);
  });
  const leave = () => {
    dropLink();
    router.replace('/');
  };
  return (
    <div className="page">
      <h1 className="hidden">Shared link</h1>
      {link === null && <State title="No link arrived" actions={<><Link className="button" href="/">Paste one instead</Link><Link className="plain" href="/help/sharing">How sharing works</Link></>}>Share the page of one piece, not a whole category, and it opens here.</State>}
      {link && !me && (error && error.code !== 'signed_out' ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Checking that you are signed in" />)}
      {link && me && (
        <section className="asked-for">
          <h2>Read this page from <span className="host">{host(link)}?</span></h2>
          <p className="address">{link}</p>
          <p className="soft">Forma reads its price, sizes and measurements, and keeps it among your pieces.</p>
          <div className="row"><button type="button" className="button" disabled={busy} onClick={read}>Read it</button><button type="button" className="plain" onClick={leave}>Leave it</button></div>
          <Problem text={problem} />
        </section>
      )}
    </div>
  );
}
