'use client';

import { useState } from 'react';
import { Choice, Select } from '@/components/ui/Field';
import { Problem } from '@/components/ui/State';
import type { Product, SavedItem } from '@/contract/v1';
import { money, STOCK } from '@/domain/words';
import type { ShownSaved } from '@/lib/offline/edits';
import { savePiece, unsavePiece } from '@/lib/offline/saved';
import type { Pick } from '@/lib/pick';
import { inSentence, sizeWord, toneOf } from '@/lib/verdict';
import { readAt } from '@/lib/when';
import { Checkout } from './Checkout';
import type { useRefresh } from './useRefresh';
import { WhichSize } from './WhichSize';

/** What the saved list shows until the API has answered. */
const draft = (p: Product, pick: Pick): SavedItem => {
  const size = p.analysis.sizes.find((s) => s.size === pick.size);
  const at = new Date().toISOString();
  return {
    id: '', version: 1, createdAt: at, updatedAt: at, product: { ...p, verdict: p.analysis.verdict, likelihood: size?.likelihood ?? null, basis: size?.basis ?? null, closestSize: p.analysis.closestSize, headline: p.analysis.headline }, size: pick.size, colour: pick.colour, note: '',
    verdict: size?.verdict ?? 'insufficient', sentence: pick.size === p.analysis.closestSize || !size ? p.analysis.sentence : size.summary, predictedAt: at, offer: null,
  };
};

interface Props { product: Product; pick: Pick; saved: ShownSaved | undefined; onPick: (p: Pick) => void; onFresh: (fresh: boolean) => void; refresh: ReturnType<typeof useRefresh>; onRead: () => Promise<void> }

export function Buy({ product: p, pick, saved, onPick, onFresh, refresh, onRead }: Props) {
  /** The choice that the shop is opened with. The address of this page follows a moment later. */
  const [leaving, setLeaving] = useState<Pick | null>(null);
  const [asking, setAsking] = useState<'save' | 'open' | null>(null);
  const here = (size: string) => p.variants.find((v) => v.size === size && (!pick.colour || v.colour === pick.colour));
  const offer = here(pick.size);
  const price = offer?.price ?? p.priceFrom;
  const stock = offer?.availability ?? 'unknown';
  const size = p.analysis.sizes.find((s) => s.size === pick.size);
  const gone = (s: string) => here(s)?.availability === 'out_of_stock';
  const unsure = !pick.size && p.sizes.length > 0;
  const save = (chosen: Pick) => {
    onFresh(true);
    void savePiece(draft(p, chosen));
  };
  const toggle = () => {
    if (unsure) return setAsking('save');
    if (!saved) return save(pick);
    onFresh(false);
    void unsavePiece(saved);
  };
  const answer = (size: string) => {
    const chosen = { ...pick, size };
    onPick(chosen);
    if (asking === 'save') save(chosen);
    else setLeaving(chosen);
    setAsking(null);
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
            options={p.sizes.map((s) => ({ value: s, label: s, gone: gone(s), spoken: `${s}, ${inSentence(s)}${s === p.analysis.closestSize ? ', closest to you' : ''}${gone(s) ? ', sold out' : ''}` }))} />
          {unsure && <p className="picked small soft">Pick one to see how it measures.</p>}
          {size && <p className="picked"><span className={toneOf(size.verdict, size.likelihood)}>{size.verdictText}.</span> {sizeWord(pick.size)}{pick.size === p.analysis.closestSize ? ', the closest to you' : ''}. <span className={stock === 'in_stock' ? undefined : 'care'}>{STOCK[stock]}.</span></p>}
        </div>
      )}
      {p.colours.length > 8 && <Select label="Color" value={pick.colour} onChange={(e) => onPick({ ...pick, colour: e.target.value })} options={p.colours.map((c) => [c, c] as const)} />}
      {p.colours.length > 1 && p.colours.length <= 8 && <Choice legend="Color" name="colour" value={pick.colour} onChange={(colour) => onPick({ ...pick, colour })} options={p.colours.map((c) => ({ value: c, label: c }))} />}
      <div>
        <div className="actions">
          {p.url && <button type="button" className="button" onClick={() => (unsure ? setAsking('open') : setLeaving(pick))}>Open at {p.store?.name ?? 'the shop'}</button>}
          <button type="button" className="button quiet save" aria-pressed={!!saved} disabled={!p.sizes.length} onClick={toggle}>
            <svg viewBox="0 0 9 24" aria-hidden="true"><path d="M0 0H9V24L4.5 20L0 24Z" /></svg>{saved ? 'Saved' : 'Save'}
          </button>
        </div>
        {!p.sizes.length && <p className="small soft picked">Add its sizes below before you save it.</p>}
        {saved?.waiting && <p className="small soft picked" role="status">Saved on this device. It will be sent when you are back online.</p>}
        {saved?.refused && <Problem text={saved.refused} />}
      </div>
      {asking && <WhichSize sizes={p.sizes.map((s) => ({ size: s, gone: gone(s) }))} onPick={answer} onClose={() => setAsking(null)} onSkip={asking === 'open' ? () => { setAsking(null); setLeaving(pick); } : undefined} />}
      {leaving && <Checkout product={p} size={leaving.size} colour={leaving.colour} was={here(leaving.size)?.price ?? p.priceFrom} onClose={() => setLeaving(null)} onRead={onRead} />}
    </div>
  );
}
