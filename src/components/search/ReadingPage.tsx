'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Loading, Problem, Trouble } from '@/components/ui/State';
import type { Job } from '@/contract/v1';
import { api, isActive, remember, useApi, usePoll, useTask } from '@/lib/data';
import { HandOver } from './HandOver';

const CLOCK = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const NEXT: Partial<Record<Job['code'], string>> = {
  robots: 'Forma does as the shop asks. You can still open the page yourself and send it from your own browser.',
  not_a_product: 'Open one piece at the shop, then copy the link from there.', not_found: 'Check the link, or look for the piece at the shop. It may have sold out for good.',
  rate_limited: 'Give the shop a few minutes before you try again.', network: 'Try again in a moment. If it keeps happening, send the page from your own browser.',
  paused: 'A free limit is close, so Forma has stopped reading pages for now. Pages you send yourself still work.', cancelled: 'Nothing was read and nothing was saved.', failed: 'Try again. If it keeps happening, send the page from your own browser.',
};

export function ReadingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: job, error, reload } = useApi('GET /jobs/:id', {}, { id });
  const { run, busy, problem } = useTask();
  const active = isActive(job);
  usePoll(active, reload);
  const ready = job?.status === 'done' && job.productId;
  useEffect(() => {
    // Replacing this page means Back goes to where the link was pasted.
    if (ready) router.replace(`/products/${ready}`);
  }, [ready, router]);

  if (!job) return <div className="page"><h1 className="hidden">Reading a page</h1>{error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Looking up this page" />}</div>;
  const change = (name: 'POST /jobs/:id/cancel' | 'POST /jobs/:id/retry') => void run(async () => remember('GET /jobs/:id', {}, { id }, await api(name, {}, { id })));
  if (!active && !ready && (job.code === 'needs_page' || job.code === 'blocked')) return <HandOver job={job} />;
  return (
    <div className="page"><div className="reading">
      <h1 aria-live="polite">{ready ? 'Read. Opening the piece' : job.message}</h1>
      {active && <div className="thread" />}
      {active && <p className="soft">{job.status === 'waiting' && job.retryAt ? `It will be tried again at ${CLOCK.format(new Date(job.retryAt))}. ` : 'This usually takes a few seconds. '}You can leave this page. The piece will be in Forma when it is done.</p>}
      {!active && !ready && <p>{NEXT[job.code] ?? ''}</p>}
      {active && <button type="button" className="plain" disabled={busy} onClick={() => change('POST /jobs/:id/cancel')}>Stop reading</button>}
      {!active && !ready && (
        <div className="row">
          {job.code !== 'not_a_product' && job.code !== 'robots' && <button type="button" className="button" disabled={busy} onClick={() => change('POST /jobs/:id/retry')}>Try again</button>}
          {(job.code === 'robots' || job.code === 'network') && <Link className="button quiet" href="/help/sharing">Send it yourself</Link>}
          <Link className="button quiet" href="/">Use another link</Link>
        </div>
      )}
      <Problem text={problem} />
      {job.url && <p className="fine soft">{job.url}</p>}
    </div></div>
  );
}
