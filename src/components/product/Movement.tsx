import type { SizeAnalysis } from '@/contract/v1';
import type { Unit } from '@/engine/types';
import { Outline } from './Outline';

/** How it should move and hang, and what nobody can tell from numbers. */
export function Movement({ size: s, unit, name, owned }: { size: SizeAnalysis; unit: Unit; name: string; owned: string | null }) {
  return (
    <>
      <div className="part stack">
        {s.risks.length ? <ul className="stack close">{s.risks.map((r) => <li key={r.code} className={r.severity === 'note' ? 'soft' : 'care'}>{r.text}</li>)}</ul> : <p>Nothing in the numbers suggests it will pull, ride up or bind.</p>}
        {s.reasons.length > 0 && <p className="small soft">{s.reasons.join(' ')}</p>}
      </div>
      <div className="part"><h3>The outline</h3>{s.shape.length > 0 && <p>{s.shape.join(' ')}</p>}<Outline fields={s.fields} name={name} owned={owned} unit={unit} /></div>
      {s.alterations.length > 0 && <div className="part"><h3>At the tailor</h3>{s.alterations.map((a) => <p key={a}>{a}</p>)}</div>}
      {s.missing.length > 0 && <div className="part"><h3>Not known</h3><ul className="marks small">{s.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      <p className="small soft part">Confidence is {s.confidence.level}. {s.confidence.reasons.join(' ')}</p>
    </>
  );
}
