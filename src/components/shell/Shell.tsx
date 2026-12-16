'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { BRAND } from '@/brand';
import { api, refreshAll, useApi, useOnline } from '@/lib/data';
import { connectLive, openChannel } from '@/lib/live';
import { claim, flush, useEdits } from '@/lib/offline/saved';

const PLACES = [['/', 'Search'], ['/saved', 'Saved'], ['/wardrobe', 'Wardrobe'], ['/profile', 'Profile']] as const;
const INSIDE: Record<string, string> = { '/search': '/', '/reading': '/', '/products': '/', '/share': '/', '/import': '/', '/compare': '/saved' };

function Sections() {
  const path = usePathname();
  const top = `/${path.split('/')[1] ?? ''}`;
  const here = INSIDE[top] ?? top;
  return (
    <nav className="sections" aria-label="Main">
      {PLACES.map(([href, label]) => <Link key={href} href={href} aria-current={here === href ? 'page' : undefined}><span>{label}</span></Link>)}
    </nav>
  );
}

function Notice() {
  const online = useOnline();
  const edits = useEdits();
  const waiting = edits.filter((e) => !e.current && !e.refused).length;
  if (online && !waiting) return null;
  const words = waiting === 1 ? 'One change is waiting' : `${waiting} changes are waiting`;
  return (
    <div className="notice" role="status">
      <p>{online ? `${words} to be sent.` : waiting ? `You are offline. ${words} on this device and will be sent when you are back.` : 'You are offline. Your saved pieces can still be read.'}</p>
      {online && <button type="button" className="plain" onClick={() => void flush()}>Send now</button>}
    </div>
  );
}

/** Keeps the page current: live updates, a fresh read when the window comes back, and waiting edits when the connection does. */
function useFresh() {
  const { data: me } = useApi('GET /me', {}, {});
  const id = me?.id;
  useEffect(() => {
    if (!id) return;
    void claim(id);
    let timer: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refreshAll(), 250);
    };
    const back = () => void flush().then(refreshAll);
    const seen = () => {
      if (document.visibilityState === 'visible') soon();
    };
    window.addEventListener('focus', soon);
    window.addEventListener('online', back);
    document.addEventListener('visibilitychange', seen);
    const stop = connectLive({ getPass: () => api('GET /realtime', {}, {}), open: openChannel, onMessage: soon });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', soon);
      window.removeEventListener('online', back);
      document.removeEventListener('visibilitychange', seen);
      stop();
    };
  }, [id]);
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  useFresh();
  return (
    <>
      <a className="skip" href="#main">Skip to the page</a>
      <header className={`masthead${path === '/' ? ' shown' : ''}`}><Link className="wordmark" href="/">{BRAND.name}</Link><Sections /></header>
      <Notice />
      <main id="main" tabIndex={-1}>{children}</main>
    </>
  );
}
