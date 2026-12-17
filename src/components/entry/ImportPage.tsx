'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Area, Field, readForm } from '@/components/ui/Field';
import { Loading, Problem, State } from '@/components/ui/State';
import { host } from '@/domain/words';
import { HTML_CAP, readAddress, readOffer, type Offer } from '@/lib/bookmarklet';
import { api, useApi, useTask } from '@/lib/data';

const PATIENCE = 12_000;

/** Asks the window that opened this one for its page, and listens to nobody else. */
function useOffer(from: { origin: string; url: string } | null | undefined) {
  const [offer, setOffer] = useState<Offer>();
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    if (!from) return;
    const opener = window.opener as Window | null;
    if (!opener) return setSilent(true);
    const nonce = crypto.randomUUID();
    const ask = () => opener.postMessage({ forma: 'ready', nonce }, from.origin);
    const asking = setInterval(ask, 400);
    const stop = () => {
      clearInterval(asking);
      clearTimeout(giveUp);
      window.removeEventListener('message', hear);
    };
    const hear = (e: MessageEvent<unknown>) => {
      const page = readOffer(e, { origin: from.origin, opener, nonce });
      if (!page) return;
      stop();
      setOffer(page);
    };
    const giveUp = setTimeout(() => {
      stop();
      setSilent(true);
    }, PATIENCE);
    window.addEventListener('message', hear);
    ask();
    return stop;
  }, [from]);
  return { offer, silent: silent && !offer };
}

/** For shops that cut the tie between two windows: the page's own source, pasted by hand. */
function ByHand({ url, onRead, busy }: { url: string; busy: boolean; onRead: (page: Offer) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    onRead({ url: f.url!, html: f.html!.slice(0, HTML_CAP) });
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field label="Address of the page" name="url" type="url" required defaultValue={url} placeholder="https://" />
      <Area label="Source of the page" hint="On a computer, choose View page source in the browser’s menu, select everything and copy it." name="html" required minLength={50} rows={6} />
      <button className="button quiet" disabled={busy}>Read this page</button>
    </form>
  );
}

/** Receives a page that you have open at a shop. Nothing is sent before you agree. */
export function ImportPage() {
  const router = useRouter();
  const { run, busy, problem } = useTask();
  const [from, setFrom] = useState<{ origin: string; url: string } | null>();
  // Being signed out is found out now, before the page is handed over. The address stays in the link.
  useApi('GET /me', {}, {});
  useEffect(() => setFrom(readAddress(location.hash)), []);
  const { offer, silent } = useOffer(from);
  const send = (page: Offer) => void run(async () => {
    const job = await api('POST /imports/page', { ...page, panels: [], via: 'bookmarklet' }, {}, { key: crypto.randomUUID() });
    router.replace(`/reading/${job.id}`);
  });
  const shop = from ? host(from.origin) : '';
  return (
    <div className="page">
      <h1 className="hidden">A page from a shop</h1>
      {from === null && (
        <>
          <State title="Nothing arrived yet" actions={<><Link className="button" href="/help/sharing">Set up the bookmark</Link><Link className="plain" href="/">Go to search</Link></>}>This page receives what the Forma bookmark sends. Open a piece at a shop and press the bookmark there.</State>
          <ByHand url="" busy={busy} onRead={send} />
        </>
      )}
      {from && !offer && !silent && <Loading what={`Waiting for the page from ${shop}`} />}
      {from && silent && (
        <>
          <State title={`${shop} did not hand the page over`} actions={<a className="button quiet" href={from.url}>Go back to the piece</a>}>Keep the shop’s window open and press the bookmark once more. Some shops cut the tie between two windows. Then you can paste the page here yourself.</State>
          <ByHand url={from.url} busy={busy} onRead={send} />
        </>
      )}
      {from && offer && (
        <section className="asked-for">
          <h2>Use this page from <span className="host">{shop}?</span></h2>
          <p className="address">{offer.url}</p>
          <p className="soft">{Math.max(1, Math.round(offer.html.length / 1024)).toLocaleString('en-US')} KB, exactly as you saw it{offer.html.length >= HTML_CAP ? ', cut off at the longest length Forma takes' : ''}. Nothing has been sent yet. If the page shows your name because you are signed in at the shop, that is part of it.</p>
          <div className="row"><button type="button" className="button" disabled={busy} onClick={() => send(offer)}>Use it</button><Link className="plain" href="/">Leave it</Link></div>
        </section>
      )}
      <Problem text={problem} />
    </div>
  );
}
