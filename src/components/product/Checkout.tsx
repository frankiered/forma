'use client';

import { useEffect, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { Loading, Problem } from '@/components/ui/State';
import type { Output, Product } from '@/contract/v1';
import { host, money, STOCK } from '@/domain/words';
import { api, useTask } from '@/lib/data';
import { sizeWord } from '@/lib/verdict';
import { readAt } from '@/lib/when';
import { useRefresh } from './useRefresh';

interface Props { product: Product; size: string; colour: string; was: number | null; onClose: () => void; onRead: () => Promise<void> }

/** Says what the shop will open with, and at which price, before anything opens. Forma never orders. */
export function Checkout({ product: p, size, colour, was, onClose, onRead }: Props) {
  const { run, problem } = useTask();
  const [out, setOut] = useState<Output<'POST /products/:id/checkout'>>();
  const [opened, setOpened] = useState(false);
  const shop = p.store?.name ?? (p.url ? host(p.url) : 'the shop');
  const check = () => run(async () => setOut(await api('POST /products/:id/checkout', { size, colour }, { id: p.id })));
  const refresh = useRefresh(p.id, () => Promise.all([check(), onRead()]));
  useEffect(() => {
    void check();
    // Asked once, when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Sheet title={`Open at ${shop}`} onClose={onClose}>
      {!out && !problem && <Loading what="Checking the address, the price and the stock" />}
      <Problem text={problem} />
      {out && (
        <div className="stack wide">
          <div className="stack close">
            <p>{p.title}</p>
            <p className="soft">{[out.colour, out.size && sizeWord(out.size).toLowerCase()].filter(Boolean).join(', ') || 'No color or size chosen'}</p>
          </div>
          <div className="stack close">
            <p className="price">{money(out.price, out.currency)}</p>
            <p className="small">{STOCK[out.availability]}. <span className={out.stale ? 'care' : 'soft'}>{readAt(out.checkedAt)}.</span></p>
            {out.price !== null && was !== null && out.price !== was && <p className="small care">It was {money(was, out.currency)} when you last looked.</p>}
            {out.stale && <p className="small care">This price is old, so the shop may ask for a different one.</p>}
            {out.stale && <button type="button" className="plain" disabled={refresh.active} onClick={refresh.start}>{refresh.active ? `Reading the page at ${shop}` : 'Read the price again first'}</button>}
            <Problem text={refresh.problem} />
          </div>
          <p className="small">{out.message} You order and pay there, not here.</p>
          <div className="row">
            <a className="button" href={out.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>Open {shop}</a>
            <span className="small soft" role="status">{opened ? 'Opened in a new tab.' : 'Opens in a new tab.'}</span>
          </div>
          {opened && <p className="small soft">When it arrives, note how it fits under Profile. The next answer gets better for it.</p>}
        </div>
      )}
    </Sheet>
  );
}
