import Link from 'next/link';
import type { ReactNode } from 'react';
import { Picture } from '@/components/ui/Picture';
import { Ribbon } from '@/components/ui/Ribbon';
import { money, STOCK } from '@/domain/words';
import type { ShownSaved } from '@/lib/offline/edits';
import { sizeWord } from '@/lib/verdict';
import { readAt } from '@/lib/when';

/** The first sentence is enough in the catalog. The piece's own page has the rest. */
const opening = (sentence: string) => /^[^.]+\./.exec(sentence)?.[0] ?? sentence;

interface Props { item: ShownSaved; eager?: boolean; /** Leads nowhere, for the offline page. */ still?: boolean; heading?: 'h2' | 'h3'; children?: ReactNode }
export function SavedLook({ item, eager, still, heading: Name = 'h3', children }: Props) {
  const { product: p, offer } = item;
  const price = offer ?? { price: p.priceFrom, currency: p.currency, availability: p.availability, checkedAt: p.checkedAt, stale: p.stale };
  const look = (
    <>
      <div className="mat"><Ribbon /><Picture src={p.imageUrl} alt={`${p.title}${item.colour ? ` in ${item.colour.toLowerCase()}` : ''}`} eager={eager} cut={{ category: p.category }} /></div>
      <div className="caption">
        <p className="advice">{opening(item.sentence)}</p>
        <Name className="name">{p.title}, {item.colour ? `${item.colour.toLowerCase()}, ` : ''}{sizeWord(item.size).toLowerCase()}</Name>
      </div>
    </>
  );
  return (
    <article className="look">
      {still ? look : <Link href={`/products/${p.id}?size=${encodeURIComponent(item.size)}${item.colour ? `&color=${encodeURIComponent(item.colour)}` : ''}`}>{look}</Link>}
      <p className="facts figures">{money(price.price, price.currency)}. {STOCK[price.availability]}. <span className={price.stale ? 'care' : undefined}>{price.stale ? `${readAt(price.checkedAt)}. It may have changed` : readAt(price.checkedAt)}</span>.</p>
      {item.waiting && <p className="facts">Waiting to be sent.</p>}
      {children}
    </article>
  );
}
