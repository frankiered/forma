'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { Select } from '@/components/ui/Field';
import { Picture } from '@/components/ui/Picture';
import { Loading, State, Trouble } from '@/components/ui/State';
import type { Comparison } from '@/contract/v1';
import { money } from '@/domain/words';
import type { Unit } from '@/engine/types';
import { formatDifference, formatNumber } from '@/engine/units';
import { useApi, useUnit } from '@/lib/data';
import { sizeWord, toneOf, verdictSize } from '@/lib/verdict';
import { readAt } from '@/lib/when';

type Row = Comparison['rows'][number];
/** Half a centimeter is within the error of a tape measure on cloth. */
const SAME = 0.5;

function Differences({ rows, unit, names, same }: { rows: Row[]; unit: Unit; names: [string, string]; same?: boolean }) {
  const cell = (cm: number | null, r: Row) => (
    <>{cm === null ? <span className="small soft">Unknown</span> : formatNumber(cm, unit)}{!same && cm !== null && r.ownedCm !== null && <span className="sub">{formatDifference(cm - r.ownedCm, unit)} to yours</span>}</>
  );
  return (
    <table className={`differences${same ? ' same' : ''}`}>
      <caption className="hidden">{same ? 'Parts that are the same or unknown' : 'Parts that differ, the largest difference first'}</caption>
      <thead><tr><th scope="col">Flat, {unit}</th>{names.map((n, i) => <th key={i} scope="col">{n}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.field}><th scope="row">{r.label}{!r.comparable && r.aCm !== null && r.bCm !== null && <span className="sub">Measured between different points</span>}</th><td>{cell(r.aCm, r)}</td><td>{cell(r.bCm, r)}</td></tr>)}</tbody>
    </table>
  );
}

export function ComparePage() {
  const q = useSearchParams();
  const router = useRouter();
  const unit = useUnit();
  const ask = { a: q.get('a') ?? '', sizeA: q.get('sizeA') ?? '', b: q.get('b') ?? '', sizeB: q.get('sizeB') ?? '', tee: q.get('tee') ?? undefined };
  const whole = !!ask.a && !!ask.b;
  const { data: c, error, reload } = useApi(whole ? 'GET /compare' : null, ask, {});
  const { data: a } = useApi(whole ? 'GET /products/:id' : null, { tee: undefined }, { id: ask.a });
  const { data: b } = useApi(whole ? 'GET /products/:id' : null, { tee: undefined }, { id: ask.b });
  useEffect(() => {
    const leave = (e: KeyboardEvent) => {
      if (e.key === 'Escape') router.push('/saved');
    };
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, [router]);
  const change = (key: string, value: string) => {
    const next = new URLSearchParams(q);
    next.set(key, value);
    window.history.replaceState(null, '', `?${next}`);
  };
  const top = <div className="compare-top"><h1 className="wordmark">Two pieces</h1><Link className="plain" href="/saved">Close</Link></div>;
  if (!whole) return <div className="compare">{top}<State plate title="Pick two pieces first" actions={<Link className="button" href="/saved">Go to saved pieces</Link>}>Open Saved, choose Compare two, and pick them there.</State></div>;
  if (!c) return <div className="compare">{top}{error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Laying the two side by side" />}</div>;

  const differ = c.rows.filter((r) => r.differenceCm !== null && r.comparable && Math.abs(r.differenceCm) >= SAME);
  const rest = c.rows.filter((r) => !differ.includes(r));
  const sides = [['a', 'sizeA', c.a, a], ['b', 'sizeB', c.b, b]] as const;
  const names: [string, string] = c.a.product.id === c.b.product.id ? [sizeWord(c.a.size), sizeWord(c.b.size)] : [`${c.a.product.brand || c.a.product.title}, ${c.a.size}`, `${c.b.product.brand || c.b.product.title}, ${c.b.size}`];
  return (
    <div className="compare">
      {top}
      <div className="compare-grid">
        <div className="pair">{sides.map(([key, sizeKey, side, product]) => (
          <section key={key} aria-label={side.product.title}>
            <Link href={`/products/${side.product.id}?size=${encodeURIComponent(side.size)}`}><div className="mat"><Picture src={side.product.imageUrl} alt={side.product.title} eager cut={{ category: side.product.category }} /></div></Link>
            <h2>{side.product.title}</h2>
            <p className="small"><span className={toneOf(side.analysis.verdict, side.analysis.likelihood)}>{side.analysis.verdictText}.</span></p>
            <p className="fine soft figures">{money(side.product.priceFrom, side.product.currency)}. {readAt(side.product.checkedAt)}.</p>
            {product && product.sizes.length > 1 && <Select label="Size" value={side.size} onChange={(e) => change(sizeKey, e.target.value)} options={product.sizes.map((s) => [s, sizeWord(s)] as const)} />}
          </section>
        ))}</div>
        <div>
          <div className="why" aria-live="polite"><p className={`verdict ${verdictSize(c.why)}`}>{c.why}</p>{c.owned && <p className="advice-more">Both are held against your {c.owned.label}.</p>}</div>
          {differ.length > 0 ? <Differences rows={differ} unit={unit} names={names} /> : <p className="soft">Nothing both shops measure is more than {formatNumber(SAME, unit)} {unit} apart.</p>}
          {rest.length > 0 && <details className="fold narrow"><summary><h2>The same, or not known</h2></summary><Differences same rows={rest} unit={unit} names={names} /></details>}
        </div>
      </div>
    </div>
  );
}
