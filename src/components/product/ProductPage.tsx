'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Confirm } from '@/components/ui/Confirm';
import { Copy } from '@/components/ui/Copy';
import { Select } from '@/components/ui/Field';
import { Fold } from '@/components/ui/Fold';
import { Loading, Trouble } from '@/components/ui/State';
import type { Product, SizeAnalysis } from '@/contract/v1';
import { api, refreshAll, remember, useApi, usePreferences } from '@/lib/data';
import { useSaved } from '@/lib/offline/saved';
import { firstPick } from '@/lib/pick';
import { BASIS } from '@/domain/words';
import { inSentence, sizeWord, verdictLine, verdictParts, verdictSize } from '@/lib/verdict';
import { readAt } from '@/lib/when';
import { Buy } from './Buy';
import { Details, NumberGrid } from './Correct';
import { Movement } from './Movement';
import { Offers } from './Offers';
import { PasteChart } from './PasteChart';
import { Plate } from './Plate';
import { Sizes } from './Sizes';
import { Sources } from './Sources';
import { shownCm, Tapes } from './Tape';
import { useRefresh } from './useRefresh';

function Nearest({ of: s }: { of: SizeAnalysis }) {
  if (!s.nearest || s.nearest.claim === 'not_enough_data') return null;
  return <p>{s.nearest.claim === 'similar' ? 'It should wear like your' : 'Of what you own, it is nearest to your'} {s.nearest.label}{s.nearest.sameFabric === false ? ', in a different kind of cloth' : ''}.</p>;
}

/** Someone new has no ranges, so nothing can be judged yet. This is the way out. */
function FirstRanges() {
  const bands = useApi('GET /fit', {}, {}).data?.current.settings.bands;
  if (!bands || bands.low || bands.medium) return null;
  return <p><Link className="button" href="/profile/ranges">Set your trial ranges</Link></p>;
}

export function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const query = useSearchParams();
  const router = useRouter();
  const preferences = usePreferences();
  const unit = preferences?.unit ?? 'cm';
  const tee = query.get('tee') ?? undefined;
  const { data: p, error, reload } = useApi('GET /products/:id', { tee }, { id });
  const { data: garments } = useApi('GET /garments', {}, {});
  const { items } = useSaved();
  const refresh = useRefresh(id, reload);
  const [fresh, setFresh] = useState(false);
  if (!p) {
    return (
      <div className="page"><h1 className="hidden">Piece</h1>
        {error ? <Trouble error={error} retry={() => void reload()}><Link className="plain" href="/saved">Go to saved pieces</Link></Trouble> : <Loading what="Opening the piece" />}
      </div>
    );
  }

  const pick = firstPick(p, query, preferences?.usualSize ?? '');
  const go = (change: Record<string, string>) => {
    const q = new URLSearchParams(query);
    for (const [k, v] of Object.entries(change)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    window.history.replaceState(null, '', `?${q}${location.hash}`);
  };
  const change = (next: Product) => {
    remember('GET /products/:id', { tee }, { id }, next);
    void refreshAll();
  };
  const a = p.analysis;
  const size = a.sizes.find((s) => s.size === pick.size);
  const saved = items?.find((s) => s.product.id === p.id && s.size === pick.size && s.colour === pick.colour);
  const word = pick.size ? inSentence(pick.size) : '';
  const [short, reason] = verdictParts(a.headline, a.sentence);
  const line = !a.calibrated ? short : !size || size.size === a.closestSize || !a.closestSize ? verdictLine(a.headline, a.sentence) : `${sizeWord(pick.size)}. ${size.summary}`;
  const sameKind = garments?.items.filter((g) => g.category === p.category) ?? [];
  const owned = a.owned && `Your ${garments?.items.find((g) => g.id === a.owned!.garmentId)?.name ?? a.owned.label}`;
  const cm = (field: string) => { const f = size?.fields.find((x) => x.field === field); return f && shownCm(f); };
  const outside = size?.fields.filter((f) => ['above', 'below', 'depends'].includes(f.position)).length ?? 0;
  const told = size?.fields.filter((f) => shownCm(f) !== null) ?? [];
  const measured = told.every((f) => f.cm !== null) ? 'measured' : told.some((f) => f.cm !== null) ? 'partly measured' : 'estimated';
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

  return (
    <div className="page piece">
      <button type="button" className="back plain" onClick={() => router.back()}>Back</button>
      <article className="spread">
        <Plate images={p.images} alt={`${p.title}${pick.colour ? ` in ${pick.colour.toLowerCase()}` : ''}`} saved={!!saved} fresh={fresh} cut={{ category: p.category, chest: cm('chest'), waist: cm('waist'), hem: cm('hem'), length: cm('frontLength'), sleeve: cm('sleeveLength') }} />
        <div>
          <p className={`verdict ${verdictSize(line)}`}>{line}</p>
          <div className="advice-more">
            {!a.calibrated && <p>{reason}</p>}
            {!a.calibrated && p.category === 'tshirt' && <FirstRanges />}
            {size?.basis && size.basis !== 'measured' && <p className="small soft">{BASIS[size.basis]}. {size.basis === 'partly_measured' ? 'The numbers below say which is which.' : 'Nobody has measured this piece for Forma yet.'}</p>}
            {size && a.calibrated && !line.includes(size.compromise) && <p>{size.compromise}</p>}
            {size && <Nearest of={size} />}
            {size?.withheldBecause && size.likelihood === null && a.calibrated && <p>{size.withheldBecause}</p>}
          </div>
          <Buy product={p} pick={pick} saved={saved} refresh={refresh} onRead={reload} onFresh={setFresh} onPick={(next) => { setFresh(false); go({ size: next.size, color: next.colour }); }} />
        </div>
      </article>

      <div className="folds">
        <Fold broad id="sizes" title="Sizes side by side" hint={a.sizes.length > 1 ? `${a.sizes.length > 6 ? `${a.sizes.length} sizes` : a.sizes.map((s) => s.size).join(', ')}, with every number the shop gives` : a.sizes.length ? 'Only one size is known' : 'No sizes are known yet'}><Sizes product={p} unit={unit} colour={pick.colour} /></Fold>
        {size && (
          <Fold id="measurements" title={`The ${word}, ${measured}`} hint={!a.calibrated ? 'Against the one you own' : outside ? `${outside === 1 ? 'One part is' : `${outside} parts are`} outside what should fit you` : 'Against what should fit you and a piece you own'}>
            {sameKind.length > 1 && <div className="against"><Select label="Compare with" value={a.owned?.garmentId ?? ''} onChange={(e) => go({ tee: e.target.value })} options={sameKind.map((g) => [g.id, [g.brand, g.name, g.labelSize].filter(Boolean).join(' ')] as const)} /></div>}
            <Tapes fields={size.fields} unit={unit} name={`This piece, ${word}`} owned={owned} />
          </Fold>
        )}
        {size && <Fold id="movement" title="How it moves and hangs" hint={size.risks.length ? `${size.risks[0]!.text.split('. ')[0]!.replace(/\.$/, '')}.` : 'Nothing in the numbers asks for care'}><Movement size={size} unit={unit} name={`This piece, ${word}`} owned={owned} /></Fold>}
        <Fold id="sources" title="Where each fact came from" hint={p.disagreements.some((d) => !d.settled) ? 'Two sources disagree. You can settle it here.' : 'Every number with its source and date'}><Sources product={p} size={pick.size} unit={unit} onChange={change} /></Fold>
        <Fold id="offers" title="Other colors and offers" hint={p.variants.length ? `${count(p.colours.length, 'color')}, ${count(p.sizes.length, 'size')}` : 'None known'}><Offers product={p} /></Fold>
        <Fold broad id="numbers" title="Correct the numbers" hint="Type over anything that is wrong. Yours always win."><NumberGrid product={p} unit={unit} onChange={change} /></Fold>
        <Fold id="chart" title="Paste a size chart" hint="When the shop has one that Forma could not read"><PasteChart product={p} unit={unit} onChange={change} /></Fold>
        <Fold id="details" title="Correct the details" hint="Name, fabric, stretch, hem and cut"><Details key={p.version} product={p} onChange={change} /></Fold>
        <Fold id="ask" title="Ask the shop" hint={a.settle.length ? `To learn the ${a.settle.map((s) => s.toLowerCase()).join(' and ')}` : 'A message ready to send'}>
          <div className="stack wide"><p className="letter">{a.questionForShop}</p><div className="row"><Copy text={a.questionForShop}>Copy the message</Copy>{p.url && <a className="small" href={p.url} target="_blank" rel="noopener noreferrer">Open the shop’s page</a>}</div></div>
        </Fold>
        <Fold id="keeping" title="Keep it current" hint={readAt(p.checkedAt)}>
          <div className="stack wide">
            {p.url && (
              <div className="stack">
                <p>Reads the shop’s page again for the price, the stock and the size table. Your own corrections stay.</p>
                <button type="button" className="button quiet" disabled={refresh.active} onClick={refresh.start}>{refresh.active ? 'Reading the page' : 'Read the page again'}</button>
                {refresh.ended && <p className={`small ${refresh.ended.status === 'done' ? 'works' : 'care'}`} role="status">{refresh.ended.message}</p>}
              </div>
            )}
            <p><Link href={`/profile/log?product=${p.id}&size=${encodeURIComponent(pick.size)}#add`}>Note how it turned out</Link></p>
            <Confirm ask="This removes the piece, its numbers and its place in your saved list." yes="Remove it" onYes={async () => { await api('DELETE /products/:id', {}, { id }); router.push('/saved'); }}>Remove this piece from Forma</Confirm>
          </div>
        </Fold>
      </div>
    </div>
  );
}
