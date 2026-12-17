'use client';

import Link from 'next/link';
import { Picture } from '@/components/ui/Picture';
import { Loading, State, Trouble } from '@/components/ui/State';
import type { Garment } from '@/contract/v1';
import { CATEGORIES } from '@/domain/categories';
import { useApi } from '@/lib/data';

/** The drawing follows the garment's own numbers when there is no photo. */
export const cutOf = (g: Garment) => {
  const cm = (field: string) => g.measurements.find((m) => m.field === field)?.cm;
  return { category: g.category, chest: cm('chest'), waist: cm('waist'), hem: cm('hem'), length: cm('frontLength'), sleeve: cm('sleeveLength') };
};

function Piece({ garment: g, eager }: { garment: Garment; eager: boolean }) {
  return (
    <article className="look">
      <Link href={`/wardrobe/${g.id}`}>
        <div className="mat"><Picture src={g.photos[0]?.url} alt="" eager={eager} cut={cutOf(g)} /></div>
        <div className="caption">
          <h2 className="advice">{g.name}</h2>
          <p className="name">{[g.brand, g.labelSize && `size ${g.labelSize}`].filter(Boolean).join(', ') || CATEGORIES[g.category].label}</p>
          <p className="facts">{g.measurements.length ? `${g.measurements.length} measurements` : 'Not measured yet'}{g.isReference ? '' : '. Not used for comparing'}</p>
        </div>
      </Link>
    </article>
  );
}

export function WardrobePage() {
  const { data, error, reload } = useApi('GET /garments', {}, {});
  return (
    <div className="page">
      <div className="page-head">
        <h1>Wardrobe</h1>
        {!!data?.items.length && <Link className="button quiet" href="/wardrobe/new">Add a piece</Link>}
        {!!data?.items.length && <p className="lead">What you own and have measured. Every new piece is held against these.</p>}
      </div>
      {!data && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening your wardrobe" />)}
      {data?.items.length === 0 && (
        <State plate title="Start with one tee that fits" actions={<Link className="button" href="/wardrobe/new">Measure a piece</Link>}>
          Lay your best tee flat, measure it, and say how each part feels. Forma then has something real to hold new pieces against.
        </State>
      )}
      {!!data?.items.length && <div className="catalog four">{data.items.map((g, i) => <Piece key={g.id} garment={g} eager={i < 4} />)}</div>}
    </div>
  );
}
