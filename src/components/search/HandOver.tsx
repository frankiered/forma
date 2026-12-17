'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BRAND } from '@/brand';
import type { Job } from '@/contract/v1';
import { host } from '@/domain/words';
import { useApi, usePoll } from '@/lib/data';
import { arrivedSince, deviceOf, type Device } from '@/lib/handover';

const HOW: Record<Device, { title: string; steps: string[]; help: string }> = {
  iphone: {
    title: `Open the page and share it to ${BRAND.name}`,
    steps: ['Look the piece over as usual. If it has a size guide, open that too.', `Tap Share, then ${BRAND.name}.`, 'Come back here. The piece opens by itself.'],
    help: `${BRAND.name} is not in the list? Set it up once`,
  },
  android: {
    title: `Open the page and send it to ${BRAND.name}`,
    steps: ['Look the piece over as usual. If it has a size guide, open that too.', `Tap the address bar, type the name of your ${BRAND.name} bookmark and choose it.`, 'Say yes to the page it shows. The piece opens by itself.'],
    help: 'No bookmark yet? Set it up once',
  },
  computer: {
    title: `Open the page and send it to ${BRAND.name}`,
    steps: ['Look the piece over as usual. If it has a size guide, open that too.', `Press the ${BRAND.name} bookmark in your browser.`, 'Say yes to the page it shows. The piece opens by itself.'],
    help: 'No bookmark yet? Set it up once',
  },
};

/** Many shops only open for a person with a browser. Handing the page over is an ordinary step, not a failure. */
export function HandOver({ job }: { job: Job }) {
  const router = useRouter();
  const [device, setDevice] = useState<Device>('computer');
  useEffect(() => setDevice(deviceOf(navigator.userAgent, navigator.maxTouchPoints)), []);
  const { data: jobs, reload } = useApi('GET /jobs', {}, {});
  usePoll(true, reload);
  const arrived = arrivedSince(job, jobs?.items ?? []);
  useEffect(() => {
    if (arrived) router.replace(`/products/${arrived}`);
  }, [arrived, router]);
  const shop = job.store?.name ?? (job.url ? host(job.url) : 'the shop');
  const { title, steps, help } = HOW[device];
  return (
    <div className="page"><div className="reading">
      <h1 aria-live="polite">{arrived ? 'It arrived. Opening the piece' : title}</h1>
      <p className="soft">{shop} shows its pages to people, not to tools. Many shops do, so this is a usual step.</p>
      {job.atHome && <p>If the reader on your computer is running, it opens this page by itself and the piece appears here in about a minute.</p>}
      {job.url && <a className="button" href={job.url} target="_blank" rel="noopener noreferrer">Open it at {shop}</a>}
      <ol className="steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <p className="inline-links"><Link href="/help/sharing">{help}</Link><Link href={`/products/new${job.url ? `?url=${encodeURIComponent(job.url)}` : ''}`}>Type the piece in instead</Link><Link href="/">Use another link</Link></p>
    </div></div>
  );
}
