import type { FieldView } from '@/contract/v1';
import { FABRIC, range } from '@/domain/words';
import type { Unit } from '@/engine/types';
import { formatDifference, formatLength, fromCm, toCm } from '@/engine/units';

/** Half the width of every strip. The same for all, so equal gaps mean equal lengths. */
const REACH = 9;
const LENGTHWISE = ['frontLength', 'backLength', 'sleeveLength', 'inseam', 'frontRise', 'armhole', 'centerFrontLength', 'sideLength'];

/** "2 cm long", "1.5 cm narrow", "in your range". */
export function gapWords(f: FieldView, unit: Unit): { text: string; tone: string } {
  if (f.cm === null) return { text: 'Not published', tone: 'soft' };
  const band = f.bands[0];
  if (!band) return { text: '', tone: 'soft' };
  if (f.position === 'within') return { text: 'In your range', tone: 'works' };
  if (f.position === 'depends') {
    const fits = f.bands.find((b) => f.cm! >= b.min && f.cm! <= b.max);
    return { text: fits ? `In range only if it ${FABRIC[fits.fabric].toLowerCase()}` : 'Depends on the stretch', tone: 'care' };
  }
  const over = f.cm > band.max;
  const word = LENGTHWISE.includes(f.field) ? (over ? 'long' : 'short') : over ? 'wide' : 'narrow';
  return { text: `${formatLength(over ? f.cm - band.max : band.min - f.cm, unit)} ${word}`, tone: 'care' };
}

function Tape({ f, unit }: { f: FieldView; unit: Unit }) {
  const lows = f.bands.map((b) => b.min);
  const highs = f.bands.map((b) => b.max);
  const center = f.bands.length ? (Math.min(...lows) + Math.max(...highs)) / 2 : (f.ownedCm ?? f.cm ?? 0);
  const at = (cm: number) => 50 + ((cm - center) / REACH) * 50;
  const held = (cm: number) => `${Math.min(98.5, Math.max(1.5, at(cm)))}%`;
  const step = unit === 'in' ? 0.5 : 1;
  const first = Math.ceil(fromCm(center - REACH, unit) / step);
  const ticks = Array.from({ length: Math.floor(fromCm(REACH * 2, unit) / step) + 1 }, (_, i) => (first + i) * step);
  const own = f.comparable ? f.ownedCm : null;
  return (
    <svg className="tape" aria-hidden="true">
      {f.bands.map((b, i) => {
        const [y, height] = f.bands.length > 1 ? [i * 17, 17] : [0, 34];
        return (
          <g key={b.fabric}>
            <rect className="range" x={`${at(b.min)}%`} width={`${at(b.max) - at(b.min)}%`} y={y} height={height} />
            {[b.min, b.max].map((end) => <line key={end} className="range-end" x1={`${at(end)}%`} x2={`${at(end)}%`} y1={y} y2={y + height} />)}
          </g>
        );
      })}
      {ticks.map((t) => <line key={t} className="tick" x1={`${at(toCm(t, unit))}%`} x2={`${at(toCm(t, unit))}%`} y1={t % (unit === 'in' ? 1 : 5) === 0 ? 22 : 28} y2={34} />)}
      {own !== null && <circle className="own" cx={held(own)} cy={17} r={5.5} />}
      {f.cm !== null && <><line className="this" x1={held(f.cm)} x2={held(f.cm)} y1={4} y2={30} /><circle className="this" cx={held(f.cm)} cy={17} r={4} /></>}
    </svg>
  );
}

/** Every measured part: the number, a strip of tape, and what it means in words. */
export function Tapes({ fields, unit, name, owned }: { fields: FieldView[]; unit: Unit; name: string; owned: string | null }) {
  const shown = fields.filter((f) => f.cm !== null || f.bands.length);
  const two = fields.some((f) => f.bands.length > 1);
  return (
    <>
      <ul className="legend">
        <li><svg width="12" height="16" aria-hidden="true"><line x1="6" x2="6" y1="0" y2="16" stroke="var(--ink)" strokeWidth="2" /><circle cx="6" cy="8" r="4" fill="var(--ink)" /></svg>{name}</li>
        {owned && <li><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="var(--paper)" stroke="var(--ink)" strokeWidth="1.6" /></svg>{owned}</li>}
        {shown.some((f) => f.bands.length) && <li><svg width="26" height="14" aria-hidden="true"><rect x="0.5" y="0" width="25" height="14" fill="var(--card)" /><path d="M0.5 0V14M25.5 0V14" stroke="var(--soft)" /></svg>{two ? 'Your trial ranges, above if it barely stretches, below if it stretches' : 'Your trial range'}</li>}
      </ul>
      <ul className="tapes">{shown.map((f) => {
        const says = gapWords(f, unit);
        return (
          <li key={f.field}>
            <span className="part-name">{f.label}</span>
            <span className="cm">{f.cm === null ? 'Unknown' : formatLength(f.cm, unit)}</span>
            <Tape f={f} unit={unit} />
            <p className="says">
              {says.text ? <span className={says.tone}>{says.text}. </span> : <span className="soft">For comparison only. </span>}
              <span className="soft figures">
                {f.bands.length === 1 && f.bands[0] && `Range ${range(f.bands[0], unit)}. `}
                {f.differenceCm !== null && f.comparable && `${formatDifference(f.differenceCm, unit)} against yours. `}
                {!f.comparable && 'Measured between other points than yours, so not compared. '}
                {f.cm !== null && f.comparable && f.landmark === 'unknown' && 'Where the shop measured is not confirmed.'}
              </span>
            </p>
          </li>
        );
      })}</ul>
    </>
  );
}
