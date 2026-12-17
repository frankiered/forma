'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Picture } from '@/components/ui/Picture';
import { Problem } from '@/components/ui/State';
import type { SearchHit } from '@/contract/v1';
import { FILTER, VERDICT, brandAt, money } from '@/domain/words';
import { api, useTask } from '@/lib/data';
import { inSentence, sizeWord, TONE } from '@/lib/verdict';

const list = (words: string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** What can be said about the fit before the piece is opened. */
function fitLine(hit: SearchHit, scored: boolean): string {
  if (!hit.start) return scored ? 'Open it to see how it would fit.' : 'Open it for its sizes and numbers.';
  return hit.start.soldOut ? `${sizeWord(hit.start.size)} is sold out.` : `Start with ${inSentence(hit.start.size)}.`;
}
/** Some stores say what is in stock by color only. */
function stockLine({ sizesInStock: sizes, availability }: SearchHit): string {
  if (sizes.length) return sizes.length > 6 ? `In stock in ${sizes.length} sizes` : `In stock: ${sizes.join(', ')}`;
  return availability === 'in_stock' ? 'In stock, sizes not listed' : availability === 'out_of_stock' ? 'Sold out' : 'Stock not confirmed';
}

export function HitLook({ hit, scored }: { hit: SearchHit; scored: boolean }) {
  const router = useRouter();
  const { run, busy, problem } = useTask();
  const read = () => void run(async () => router.push(`/reading/${(await api('POST /imports', { url: hit.url, via: 'search' }, {}, { key: crypto.randomUUID() })).id}`));
  const open = hit.notConfirmed.map((n) => FILTER[n] ?? n);
  return (
    <article className="look">
      <div className="mat"><Picture src={hit.imageUrl} alt="" /></div>
      <div className="caption">
        <h3 className="advice">{hit.productId ? <Link className="stretch" href={`/products/${hit.productId}`}>{hit.title}</Link> : <button type="button" className="stretch" disabled={busy} onClick={read}>{hit.title}</button>}</h3>
        <p className="name">{[brandAt(hit.brand, hit.store?.name ?? null)].filter(Boolean).map((who) => `${who}. `)}<span className="figures">{money(hit.priceFrom, hit.currency)}</span></p>
        <p className="facts cloth">{hit.composition || 'Fabric not stated'}.</p>
        <p className="facts">{hit.condition === 'used' ? 'Used. ' : ''}{stockLine(hit)}.</p>
        {open.length > 0 && <p className="facts care">Not confirmed: {list(open)}.</p>}
        <p className="facts">{hit.verdict ? <span className={TONE[hit.verdict]}>{VERDICT[hit.verdict]}{hit.closestSize ? `, ${inSentence(hit.closestSize)}` : ''}.</span> : busy ? 'Asking the shop.' : fitLine(hit, scored)}</p>
        <Problem text={problem} />
      </div>
    </article>
  );
}
