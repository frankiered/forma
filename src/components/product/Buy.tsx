'use client';

import { useState } from 'react';
import { Choice } from '@/components/ui/Field';
import { Problem } from '@/components/ui/State';
import type { Product, SavedItem } from '@/contract/v1';
import { money, STOCK } from '@/domain/words';
import type { ShownSaved } from '@/lib/offline/edits';
import { savePiece, unsavePiece } from '@/lib/offline/saved';
import { sizeWord, TONE } from '@/lib/verdict';
import { readAt } from '@/lib/when';
import { Checkout } from './Checkout';
import type { useRefresh } from './useRefresh';

export interface Pick { size: string; colour: string }

/** What the saved list shows until the API has answered. */
const draft = (p: Product, pick: Pick): SavedItem => {
  const size = p.analysis.sizes.find((s) => s.size === pick.size);
  const at = new Date().toISOString();
  return {
    id: '', version: 1, createdAt: at, updatedAt: at, product: { ...p, verdict: p.analysis.verdict, closestSize: p.analysis.closestSize, headline: p.analysis.headline }, size: pick.size, colour: pick.colour, note: '',
    verdict: size?.verdict ?? 'insufficient', sentence: pick.size === p.analysis.closestSize || !size ? p.analysis.sentence : size.summary, predictedAt: at, offer: null,
  };
};

interface Props { product: Product; pick: Pick; saved: ShownSaved | undefined; onPick: (p: Pick) => void; onFresh: (fresh: boolean) => void; refresh: ReturnType<typeof useRefresh>; onRead: () => Promise<void> }

export function Buy({ product: p, pick, saved, onPick, onFresh, refresh, onRead }: Props) {
  const [leaving, setLeaving] = useState(false);
  const here = (size: string) => p.variants.find((v) => v.size === size && (!pick.colour || v.colour === pick.colour));
  const offer = here(pick.size);
  const price = offer?.price ?? p.priceFrom;
  const stock = offer?.availability ?? 'unknown';
  const size = p.analysis.sizes.find((s) => s.size === pick.size);
  const gone = (s: string) => here(s)?.availability === 'out_of_stock';
  const toggle = () => {
    onFresh(!saved);
    void (saved ? unsavePiece(saved) : savePiece(draft(p, pick)));
  };
  return (
    <div className="buy">
      <div className="name-line">
        <div><h1>{p.title}</h1><p className="small soft">{[p.brand, p.composition || 'Fabric not stated', p.condition === 'used' ? `Used${p.seller ? `, from ${p.seller.toLowerCase()}` : ''}` : ''].filter(Boolean).join('. ')}</p></div>
        {(p.url || price !== null) && <p className="price">{money(price, offer?.currency ?? p.currency)}</p>}
        {p.url && <p className="small price-age"><span className={p.stale ? 'care' : 'soft'}>{readAt(offer?.checkedAt ?? p.checkedAt)}{p.stale ? ', so the price may have changed' : ''}.</span> <button type="button" className="plain" disabled={refresh.active} onClick={refresh.start}>{refresh.active ? 'Reading it again' : 'Read it again'}</button></p>}
        <Problem text={refresh.problem} />
      </div>
      {p.sizes.length > 0 && (
        <div>
          <Choice legend="Size" name="size" value={pick.size} onChange={(s) => onPick({ ...pick, size: s })}
            options={p.sizes.map((s) => ({ value: s, label: s, gone: gone(s), spoken: `${s}, ${sizeWord(s).toLowerCase()}${s === p.analysis.closestSize ? ', closest to you' : ''}${gone(s) ? ', sold out' : ''}` }))} />
          {size && <p className="picked"><span className={TONE[size.verdict]}>{size.verdictText}.</span> {sizeWord(pick.size)}{pick.size === p.analysis.closestSize ? ', the closest to you' : ''}. <span className={stock === 'in_stock' ? undefined : 'care'}>{STOCK[stock]}.</span></p>}
        </div>
      )}
      {p.colours.length > 1 && <Choice legend="Color" name="colour" value={pick.colour} onChange={(colour) => onPick({ ...pick, colour })} options={p.colours.map((c) => ({ value: c, label: c }))} />}
      <div>
        <div className="actions">
          {p.url && <button type="button" className="button" onClick={() => setLeaving(true)}>Open at {p.store?.name ?? 'the shop'}</button>}
          <button type="button" className="button quiet save" aria-pressed={!!saved} disabled={!pick.size} onClick={toggle}>
            <svg viewBox="0 0 9 24" aria-hidden="true"><path d="M0 0H9V24L4.5 20L0 24Z" /></svg>{saved ? 'Saved' : 'Save'}
          </button>
        </div>
        {!pick.size && <p className="small soft picked">Add its sizes below before you save it.</p>}
        {saved?.waiting && <p className="small soft picked" role="status">Saved on this device. It will be sent when you are back online.</p>}
        {saved?.refused && <Problem text={saved.refused} />}
      </div>
      {leaving && <Checkout product={p} size={pick.size} colour={pick.colour} was={price} onClose={() => setLeaving(false)} onRead={onRead} />}
    </div>
  );
}
