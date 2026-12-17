import type { Product } from '@/contract/v1';
import { BASIS, STOCK } from '@/domain/words';
import type { Unit } from '@/engine/types';
import { formatNumber } from '@/engine/units';
import { toneOf } from '@/lib/verdict';
import { gapWords, shownCm } from './Tape';

const GRADE = { high: 'Good', medium: 'Fair', low: 'Weak' } as const;

/** Every size in its own column, the way a size chart is printed, with the answer on top. */
export function Sizes({ product: p, unit, colour }: { product: Product; unit: Unit; colour: string }) {
  const sizes = p.analysis.sizes;
  if (!sizes.length) return <p className="soft">No sizes are known yet. Paste the shop’s size chart below, or type the numbers in.</p>;
  const fields = sizes[0]!.fields.filter(({ field }) => sizes.some((s) => s.fields.some((f) => f.field === field && shownCm(f) !== null)));
  const guessed = sizes.some((s) => s.fields.some((f) => f.cm === null && f.estimate));
  const scored = sizes.some((s) => s.score !== null || s.scoreRange);
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="Sizes side by side">
      <table className="chart sizes">
        <caption>Flat widths and lengths in {unit === 'cm' ? 'centimeters' : 'inches'}.{guessed && ' Numbers with “about” were not measured. Forma works them out from size charts and similar pieces.'}</caption>
        <thead><tr><td />{sizes.map((s) => <th key={s.size} scope="col"><span className="head-serif">{s.size}</span>{s.size === p.analysis.closestSize && <span className="sub">Closest</span>}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Answer</th>{sizes.map((s) => <td key={s.size}><span className={toneOf(s.verdict, s.likelihood)}>{s.verdictText}</span>{s.basis && <span className="sub">{BASIS[s.basis]}</span>}</td>)}</tr>
          {fields.map(({ field, label }) => (
            <tr key={field}><th scope="row">{label}</th>{sizes.map((s) => {
              const f = s.fields.find((x) => x.field === field);
              const cm = f ? shownCm(f) : null;
              if (!f || cm === null) return <td key={s.size}><span className="soft">Unknown</span></td>;
              const says = gapWords(f, unit);
              return <td key={s.size}>{f.cm === null && <span className="soft">about </span>}{formatNumber(cm, unit)}{says.text && <span className={`sub ${says.tone}`}>{says.text}</span>}</td>;
            })}</tr>
          ))}
          <tr><th scope="row">Stock{colour && `, ${colour.toLowerCase()}`}</th>{sizes.map((s) => <td key={s.size}>{STOCK[p.variants.find((v) => v.size === s.size && (!colour || v.colour === colour))?.availability ?? 'unknown']}</td>)}</tr>
          <tr><th scope="row">Evidence</th>{sizes.map((s) => <td key={s.size}>{GRADE[s.evidence.level]}<span className="sub">{s.coverage}% of what matters is measured</span></td>)}</tr>
          {scored && <tr><th scope="row"><span className="sub">Score</span></th>{sizes.map((s) => <td key={s.size}><span className="sub">{s.score !== null ? `${Math.round(s.score)} of 100` : s.scoreRange ? `${Math.round(s.scoreRange[0])} to ${Math.round(s.scoreRange[1])} of 100` : 'Withheld'}</span></td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}
