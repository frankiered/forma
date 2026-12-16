'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Picture } from '@/components/ui/Picture';
import { Problem } from '@/components/ui/State';
import type { SearchHit } from '@/contract/v1';
import { FILTER, VERDICT, money } from '@/domain/words';
import { api, useTask } from '@/lib/data';
import { sizeWord, TONE } from '@/lib/verdict';

const list = (words: string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

export function HitLook({ hit }: { hit: SearchHit }) {
  const router = useRouter();
  const { run, busy, problem } = useTask();
  const read = () => void run(async () => router.push(`/reading/${(await api('POST /imports', { url: hit.url, via: 'search' }, {}, { key: crypto.randomUUID() })).id}`));
  const open = hit.notConfirmed.map((n) => FILTER[n] ?? n);
  return (
    <article className="look">
      <div className="mat"><Picture src={hit.imageUrl} alt="" /></div>
      <div className="caption">
        <h3 className="advice">{hit.productId ? <Link className="stretch" href={`/products/${hit.productId}`}>{hit.title}</Link> : <button type="button" className="stretch" disabled={busy} onClick={read}>{hit.title}</button>}</h3>
        <p className="name">{[hit.brand, hit.store && `at ${hit.store.name}`].filter(Boolean).join(' ')}. <span className="figures">{money(hit.priceFrom, hit.currency)}</span></p>
        <p className="facts">{hit.composition || 'Fabric not stated'}. {hit.condition === 'used' ? 'Used. ' : ''}{hit.sizesInStock.length ? `In stock: ${hit.sizesInStock.join(', ')}.` : 'Stock not confirmed.'}</p>
        {open.length > 0 && <p className="facts care">Not confirmed: {list(open)}.</p>}
        <p className="facts">{hit.verdict ? <span className={TONE[hit.verdict]}>{VERDICT[hit.verdict]}{hit.closestSize ? `, ${sizeWord(hit.closestSize).toLowerCase()}` : ''}.</span> : busy ? 'Asking the shop.' : 'Open it to see how it would fit.'}</p>
        <Problem text={problem} />
      </div>
    </article>
  );
}
