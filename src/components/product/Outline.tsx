import type { FieldView } from '@/contract/v1';
import type { Unit } from '@/engine/types';
import { formatLength } from '@/engine/units';
import { shownCm } from './Tape';

const LEVELS = [['chest', 62, 'Chest'], ['waist', 150, 'Midsection'], ['hem', 238, 'Hem']] as const;
/** Differences of a centimeter are hard to see, so widths are drawn from a narrower base. */
const x = (cm: number) => (cm - 30) * 6.2;

/** Two bodies on one center line: this piece solid, yours dashed. A diagram, not a preview. */
export function Outline({ fields, name, owned, unit }: { fields: FieldView[]; name: string; owned: string | null; unit: Unit }) {
  const of = (key: string) => fields.find((f) => f.field === key);
  const lines = [
    { name, dash: undefined, at: LEVELS.map(([k]) => { const f = of(k); return f ? shownCm(f) : null; }) },
    ...(owned ? [{ name: owned, dash: '3 5', at: LEVELS.map(([k]) => of(k)?.ownedCm ?? null) }] : []),
  ].filter((l) => l.at.filter((n) => n !== null).length > 1);
  if (!lines.length) return <p className="soft">The outline needs at least two of chest, midsection and hem. They are not known.</p>;
  const guessed = LEVELS.some(([k]) => of(k)?.cm === null && of(k)?.estimate);
  const spoken = lines.map((l) => `${l.name}: ${LEVELS.map(([, , label], i) => `${label.toLowerCase()} ${l.at[i] === null ? 'unknown' : formatLength(l.at[i]!, unit)}`).join(', ')}`).join('. ');
  return (
    <figure className="outline">
      <svg viewBox="0 0 440 270" role="img" aria-label={`Widths on one center line. ${spoken}`}>
        {LEVELS.map(([, y, label]) => <g key={label}><line x1="84" x2="436" y1={y} y2={y} stroke="var(--rule)" /><text x="0" y={y + 4}>{label}</text></g>)}
        {lines.map((l) => [-1, 1].map((side) => {
          const points = LEVELS.map(([, y], i) => (l.at[i] === null ? null : `${260 + side * x(l.at[i]!)} ${y}`)).filter(Boolean);
          return <path key={`${l.name}${side}`} d={`M${points.join('L')}`} fill="none" stroke="var(--ink)" strokeWidth={l.dash ? 1.5 : 2.25} strokeDasharray={l.dash} strokeLinejoin="round" strokeLinecap="round" />;
        }))}
      </svg>
      <figcaption className="fine soft">{lines.length > 1 ? `Solid is ${name.toLowerCase()}. Dashed is ${owned}. ` : ''}{guessed && 'Some of these widths are estimated. '}Widths only, with the differences drawn larger than life. It does not show how the cloth hangs.</figcaption>
    </figure>
  );
}
