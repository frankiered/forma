'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Clash } from '@/components/ui/Clash';
import { Confirm } from '@/components/ui/Confirm';
import { Field, readForm } from '@/components/ui/Field';
import { Fold } from '@/components/ui/Fold';
import { Loading, Problem, Said, Trouble } from '@/components/ui/State';
import type { Output } from '@/contract/v1';
import { day, FABRIC, range } from '@/domain/words';
import { FIELD_LABELS } from '@/engine/settings';
import { SCORED_FIELDS, type BandSet, type EngineSettings, type FabricGroup, type ScoredField, type Unit } from '@/engine/types';
import { formatNumber, parseLength, tidy, toCm } from '@/engine/units';
import { api, refreshAll, remember, useApi, usePreferences, useTask } from '@/lib/data';
import { useVersioned } from '@/lib/useVersioned';
import { SubPage } from './SubPage';

type Fit = Output<'GET /fit'>;
type Kept = Fit['current'];
const FABRICS: FabricGroup[] = ['low', 'medium'];
const THRESHOLDS = [['strongScore', 'Strong match from'], ['tryFirstScore', 'Try it first from'], ['minCoverage', 'Numbers needed for an answer, %'], ['goodCoverage', 'Numbers needed to say skip, %']] as const;
const LIMITS = [['chestSeriousBelowCm', 'Chest too tight at'], ['shoulderSeriousBelowCm', 'Shoulder too narrow at']] as const;

function Ranges({ settings: s, unit }: { settings: EngineSettings; unit: Unit }) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="Your trial ranges">
      <table className="chart"><caption>Flat widths and lengths that have worked so far. They move as you note what you wear.</caption>
        <thead><tr><td />{FABRICS.map((f) => <th key={f} scope="col">If it {FABRIC[f].toLowerCase()}</th>)}</tr></thead>
        <tbody>{SCORED_FIELDS.map((x) => <tr key={x}><th scope="row">{FIELD_LABELS[x]}</th>{FABRICS.map((f) => <td key={f}>{s.bands[f] ? range(s.bands[f][x], unit) : <span className="soft">Not set</span>}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** `first` asks only for widths and lengths. The weights and limits already have sound values, and can wait. */
function Edit({ of: kept, unit, first, onDone }: { of: Kept; unit: Unit; first: boolean; onDone: (next: Kept) => void }) {
  const s = kept.settings;
  const { save, busy, problem, setProblem, clash, keepMine, keepNewer } = useVersioned<Kept>();
  const [mine, setMine] = useState<EngineSettings>();
  const show = (cm: number) => formatNumber(cm, unit);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    const bad: string[] = [];
    // A number you did not touch keeps its full precision, so saving in inches never nudges a range.
    const length = (name: string, before: number | undefined, label: string): number => {
      const text = f[name] ?? '';
      if (before !== undefined && text === show(before)) return before;
      const v = parseLength(text);
      if (!v) bad.push(label);
      return v ? tidy(toCm(v.value, v.unit ?? unit)) : 1;
    };
    const bandSet = (fabric: FabricGroup): BandSet | null => {
      if (SCORED_FIELDS.every((x) => !f[`${fabric}-${x}-min`] && !f[`${fabric}-${x}-max`])) return null;
      return Object.fromEntries(SCORED_FIELDS.map((x) => [x, {
        min: length(`${fabric}-${x}-min`, s.bands[fabric]?.[x].min, `${FIELD_LABELS[x]}, from`), max: length(`${fabric}-${x}-max`, s.bands[fabric]?.[x].max, `${FIELD_LABELS[x]}, to`),
      }])) as BandSet;
    };
    const perField = (to: (x: ScoredField) => number) => Object.fromEntries(SCORED_FIELDS.map((x) => [x, to(x)])) as Record<ScoredField, number>;
    const bands = { low: bandSet('low'), medium: bandSet('medium') };
    if (first && !bands.low && !bands.medium) return setProblem('Fill in the widths and lengths for one kind of cloth first.');
    const next: EngineSettings = first ? { ...s, bands } : {
      ...s, bands, weights: perField((x) => Number(f[`w-${x}`])), scales: perField((x) => length(`s-${x}`, s.scales[x], `${FIELD_LABELS[x]} tolerance`)),
      ...Object.fromEntries(THRESHOLDS.map(([k]) => [k, Number(f[k])])), ...Object.fromEntries(LIMITS.map(([k, label]) => [k, length(k, s[k], label)])),
      silhouetteWarning: f.warnWaist && f.warnHem ? { waistAtLeast: length('warnWaist', s.silhouetteWarning?.waistAtLeast, 'Wide midsection'), hemAtLeast: length('warnHem', s.silhouetteWarning?.hemAtLeast, 'Wide hem') } : null,
    };
    if (bad.length) return setProblem(`Check these lengths: ${bad.join('; ')}. A fabric needs every range filled in, or none.`);
    setMine(next);
    void save(kept.version, (version) => api('PUT /fit', { settings: next, reason: f.reason || (first ? 'First ranges' : 'Edited by hand'), version }, {}), onDone);
  };
  const band = (b: BandSet | null | undefined, x: ScoredField) => (b ? range(b[x], unit) : 'Not set');
  return (
    <form className="form broad" onSubmit={submit}>
      <div className="scroll" tabIndex={0} role="region" aria-label="Ranges and weights"><table className="chart entry">
        <thead><tr><th scope="col">Flat, {unit}</th>{FABRICS.map((x) => <th key={x} scope="col">{FABRIC[x]}<span className="sub">From, to</span></th>)}{!first && <><th scope="col">Weight</th><th scope="col">Tolerance</th></>}</tr></thead>
        <tbody>{SCORED_FIELDS.map((x) => (
          <tr key={x}><th scope="row">{FIELD_LABELS[x]}</th>
            {FABRICS.map((b) => (
              <td key={b}><span className="ends">{(['min', 'max'] as const).map((end) => (
                <input key={end} inputMode="decimal" name={`${b}-${x}-${end}`} aria-label={`${FIELD_LABELS[x]}, ${FABRIC[b].toLowerCase()}, ${end === 'min' ? 'from' : 'to'}`} defaultValue={s.bands[b] ? show(s.bands[b][x][end]) : ''} />
              ))}</span></td>
            ))}
            {!first && <><td><input inputMode="decimal" name={`w-${x}`} aria-label={`${FIELD_LABELS[x]} weight`} defaultValue={s.weights[x]} /></td>
            <td><input inputMode="decimal" name={`s-${x}`} aria-label={`${FIELD_LABELS[x]} tolerance`} defaultValue={show(s.scales[x])} /></td></>}
          </tr>
        ))}</tbody>
      </table></div>
      {!first && <p className="small soft">A part loses a quarter of its share for every step of tolerance outside its range. Weights are shares, so they need not add up to 100.</p>}
      {!first && <div className="fields">
        {THRESHOLDS.map(([k, label]) => <Field key={k} label={label} type="number" min={0} max={100} step="any" name={k} defaultValue={s[k]} />)}
        {LIMITS.map(([k, label]) => <Field key={k} label={label} hint={`${unit} under your range`} inputMode="decimal" name={k} defaultValue={show(s[k])} />)}
        <Field label="Warn of a boxy shape when the midsection is at least" inputMode="decimal" name="warnWaist" defaultValue={s.silhouetteWarning ? show(s.silhouetteWarning.waistAtLeast) : ''} />
        <Field label="and the hem is at least" inputMode="decimal" name="warnHem" defaultValue={s.silhouetteWarning ? show(s.silhouetteWarning.hemAtLeast) : ''} />
        <Field full label="Why are you changing this?" hint="Kept in the history" name="reason" maxLength={200} />
      </div>}
      <button className="button" disabled={busy}>{first ? 'Save your ranges' : 'Save as a new version'}</button>
      {clash && mine && <Clash busy={busy} onMine={keepMine} onNewer={keepNewer} rows={FABRICS.flatMap((f) => SCORED_FIELDS.map((x) => ({ label: `${FIELD_LABELS[x]}, ${FABRIC[f].toLowerCase()}`, mine: band(mine.bands[f], x), newer: band(clash.settings.bands[f], x) })))} />}
      <Problem text={problem} />
    </form>
  );
}

export function RangesPage() {
  const unit = usePreferences()?.unit;
  const { data, error, reload } = useApi('GET /fit', {}, {});
  const { run, busy, problem } = useTask();
  const [said, setSaid] = useState('');
  const none = !!data && !data.current.settings.bands.low && !data.current.settings.bands.medium;
  const put = (next: Fit, words: string) => {
    remember('GET /fit', {}, {}, next);
    setSaid(words);
    void refreshAll();
  };
  const decide = (id: string, decision: 'accepted' | 'dismissed') => void run(async () => put(await api('POST /fit/suggestions/:id', { decision }, { id }), decision === 'accepted' ? 'Changed. Every piece is judged by the new range.' : 'Left as it was.'));
  return (
    <SubPage title="Trial ranges" lead="Widths and lengths that suit you so far. They are a starting point, not a rule, and they learn from what you keep and send back.">
      {(!data || !unit) && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening your ranges" />)}
      {data && unit && (
        <>
          {data.suggestions.map((s) => (
            <section key={s.id} className="suggestion part">
              <h2>{s.label}: {range(s.after, unit)} instead of {range(s.before, unit)}</h2>
              <p>{s.reason} This is for cloth that {FABRIC[s.fabric].toLowerCase()}.</p>
              <div className="row"><button type="button" className="button" disabled={busy} onClick={() => decide(s.id, 'accepted')}>Change the range</button><button type="button" className="button quiet" disabled={busy} onClick={() => decide(s.id, 'dismissed')}>Leave it</button></div>
            </section>
          ))}
          {said && <Said>{said}</Said>}
          <Problem text={problem} />
          {none ? (
            <section className="part stack">
              <h2>You have no ranges yet</h2>
              <p>Take a tee that fits you the way you like, lay it flat and measure it. Give each part a little room on both sides, and fill that in below.</p>
              <p>One kind of cloth is enough to start. Leave the other one empty.</p>
              <p><Link href="/wardrobe/new">Measure a tee step by step first</Link></p>
            </section>
          ) : <section className="part"><Ranges settings={data.current.settings} unit={unit} /></section>}
          <div className="folds">
            {!none && <Fold id="history" title="Earlier versions" hint={`This is version ${data.current.version}`}>
              <ul className="lines part">{data.current.history.map((h) => <li key={h.version}><span className="what">{h.reason}<br /><span className="small">Version {h.version}, {day(h.createdAt)}</span></span></li>)}</ul>
              {data.current.parent !== null && <Confirm ask="This brings back the version before this one. It is kept as a new step, so you can go forward again." yes="Go back one step" onYes={async () => { const current = await api('POST /fit/undo', {}, {}); put({ ...data, current }, 'Went back one step.'); }}>Undo the last change</Confirm>}
            </Fold>}
            <Fold key={none ? 'first' : 'later'} broad id="edit" unfolded={none} title={none ? 'Your first ranges' : 'Change them by hand'} hint={none ? 'Flat, from seam to seam' : 'Ranges, weights and limits'}><Edit key={data.current.version} of={data.current} unit={unit} first={none} onDone={(current) => put({ ...data, current }, none ? 'Saved. Every tee is now judged by these.' : 'Saved as a new version.')} /></Fold>
          </div>
        </>
      )}
    </SubPage>
  );
}
