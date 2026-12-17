'use client';

import { useState, type FormEvent } from 'react';
import { Clash } from '@/components/ui/Clash';
import { Confirm } from '@/components/ui/Confirm';
import { Area, Field, readForm } from '@/components/ui/Field';
import { Fold } from '@/components/ui/Fold';
import { Loading, Problem, Said, State, Trouble } from '@/components/ui/State';
import type { Output } from '@/contract/v1';
import type { BodyData, BodyInput } from '@/domain/schemas';
import { day, localDay, spoken } from '@/domain/words';
import type { Unit } from '@/engine/types';
import { formatLength, formatNumber, parseLength, tidy, toCm } from '@/engine/units';
import { api, refreshAll, useApi, usePreferences } from '@/lib/data';
import { useVersioned } from '@/lib/useVersioned';
import { SubPage } from './SubPage';

type Snapshot = Output<'GET /body'>['items'][number];
const VALUES = ['neck', 'upperChest', 'fullChest', 'underChest', 'naturalWaist', 'navel', 'trouserWaist', 'highHip', 'seat', 'shoulderCircumference', 'shoulderWidthAnatomical', 'acrossBack', 'acrossFront', 'sleeve', 'thigh', 'inseam'];
/** Where the name alone leaves open between which points to measure. */
const WHERE: Record<string, string> = { sleeve: 'Center of the back, over the shoulder, to the wrist', thigh: 'Around the widest part', inseam: 'Crotch to the floor, without shoes' };
const PAIRS = ['bicepsRelaxed', 'bicepsFlexed', 'forearms', 'wrists', 'elbows'];
const CONTEXT: Record<string, string> = { heightCm: 'Height, cm', weightLb: 'Weight, lb', bodyFatPct: 'Body fat, %', ageAtIntake: 'Age when measured', handedness: 'Handedness' };
const merge = (known: string[], extra: object) => [...new Set([...known, ...Object.keys(extra)])];
const EMPTY: BodyInput = { label: '', measuredOn: null, notes: '', data: { context: {}, values: {}, pairs: {}, unknown: [] } };

function BodyForm({ from, change, unit, onDone }: { from: BodyInput; change?: Snapshot; unit: Unit; onDone: () => void }) {
  const { save, run, busy, problem, setProblem, clash, keepMine, keepNewer } = useVersioned<Snapshot>();
  const [done, setDone] = useState(false);
  const [mine, setMine] = useState<BodyInput>();
  const { data } = from;
  const show = (cm: number | null | undefined) => (cm == null ? '' : formatNumber(cm, unit));
  const [contexts, values, pairs] = [merge(Object.keys(CONTEXT), data.context), merge(VALUES, data.values), merge(PAIRS, data.pairs)];
  const finish = () => {
    setDone(true);
    void refreshAll();
    onDone();
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    const bad: string[] = [];
    // A number you did not touch keeps its full precision. Empty means unknown, never zero.
    const length = (name: string, before: number | null | undefined): number | null => {
      const text = f[name];
      if (!text) return null;
      if (text === show(before)) return before!;
      const v = parseLength(text);
      if (!v) bad.push(`“${text}”`);
      return v && tidy(toCm(v.value, v.unit ?? unit));
    };
    const next: BodyData = {
      context: Object.fromEntries(contexts.map((k) => {
        const text = f[`c-${k}`] ?? '';
        return [k, !text ? null : Number.isFinite(Number(text)) ? Number(text) : text];
      })),
      values: Object.fromEntries(values.map((k) => [k, length(`v-${k}`, data.values[k])])),
      pairs: Object.fromEntries(pairs.map((k) => [k, { left: length(`l-${k}`, data.pairs[k]?.left), right: length(`r-${k}`, data.pairs[k]?.right) }])),
      unknown: (f.unknown ?? '').split('\n').map((s) => s.trim()).filter(Boolean),
    };
    if (bad.length) return setProblem(`${bad.join(', ')} ${bad.length === 1 ? 'is not a length' : 'are not lengths'}. Use a number such as 97 or 38 1/4.`);
    const input = { label: f.label!, measuredOn: f.measuredOn || null, notes: f.notes ?? '', data: next };
    setMine(input);
    if (change) void save(change.version, (version) => api('PATCH /body/:id', { ...input, version }, { id: change.id }), finish);
    else void run(async () => { await api('POST /body', input, {}, { key: crypto.randomUUID() }); finish(); });
  };
  return (
    <form className="form" onSubmit={submit} onChange={() => setDone(false)}>
      <div className="fields">
        <Field label="Name" name="label" required maxLength={80} defaultValue={change ? from.label : ''} placeholder="Autumn" />
        <Field label="Measured on" name="measuredOn" type="date" defaultValue={change ? from.measuredOn ?? '' : localDay()} />
        {contexts.map((k) => <Field key={k} label={CONTEXT[k] ?? spoken(k)} name={`c-${k}`} maxLength={80} defaultValue={data.context[k] ?? ''} />)}
      </div>
      <fieldset className="group"><legend>Around and across the body, {unit}</legend>
        <div className="fields tight">{values.map((k) => <Field key={k} label={spoken(k)} hint={WHERE[k]} name={`v-${k}`} inputMode="decimal" defaultValue={show(data.values[k])} placeholder="Unknown" />)}</div>
      </fieldset>
      <fieldset className="group"><legend>Left and right, {unit}</legend>
        <div className="fields tight">{pairs.map((k) => (
          <div key={k} className="field"><span className="name">{spoken(k)}</span>
            <div className="ends">
              <input name={`l-${k}`} aria-label={`${spoken(k)}, left`} inputMode="decimal" defaultValue={show(data.pairs[k]?.left)} placeholder="Left" />
              <input name={`r-${k}`} aria-label={`${spoken(k)}, right`} inputMode="decimal" defaultValue={show(data.pairs[k]?.right)} placeholder="Right" />
            </div>
          </div>
        ))}</div>
      </fieldset>
      <Area label="Still to measure" hint="One per line" name="unknown" rows={3} defaultValue={data.unknown.join('\n')} />
      <Area label="Notes" name="notes" maxLength={2000} rows={3} defaultValue={change ? from.notes : ''} />
      <div className="row"><button className="button" disabled={busy}>{change ? 'Save the changes' : 'Keep these numbers'}</button>{done && <Said>Saved.</Said>}</div>
      {clash && mine && <Clash busy={busy} onMine={keepMine} onNewer={keepNewer} rows={[
        { label: 'Name', mine: mine.label, newer: clash.label }, { label: 'Notes', mine: mine.notes, newer: clash.notes },
        ...values.map((k) => ({ label: spoken(k), mine: show(mine.data.values[k]), newer: show(clash.data.values[k]) })),
      ]} />}
      <Problem text={problem} />
    </form>
  );
}

function Numbers({ of: s, unit }: { of: Snapshot; unit: Unit }) {
  const { context, values, pairs, unknown } = s.data;
  const len = (cm: number | null | undefined) => (cm == null ? 'Unknown' : formatLength(cm, unit));
  return (
    <div className="stack wide">
      <dl className="pairs">
        {Object.entries(context).filter(([, v]) => v !== null && v !== '').map(([k, v]) => <div key={k}><dt>{(CONTEXT[k] ?? spoken(k)).split(',')[0]}</dt><dd className="figures">{v}{CONTEXT[k]?.includes(',') && ` ${CONTEXT[k]!.split(', ')[1]}`}</dd></div>)}
        {Object.entries(values).filter(([, v]) => v !== null).map(([k, v]) => <div key={k}><dt>{spoken(k)}</dt><dd className="figures">{len(v)}</dd></div>)}
        {Object.entries(pairs).filter(([, v]) => v.left !== null || v.right !== null).map(([k, v]) => <div key={k}><dt>{spoken(k)}</dt><dd className="figures">{len(v.left)}, {len(v.right)}</dd></div>)}
      </dl>
      {unknown.length > 0 && <p className="small soft">Still to measure: {unknown.join(', ')}.</p>}
      {s.notes && <p className="small">{s.notes}</p>}
    </div>
  );
}

const only = ({ label, measuredOn, notes, data }: Snapshot): BodyInput => ({ label, measuredOn, notes, data });

export function BodyPage() {
  const unit = usePreferences()?.unit;
  const { data, error, reload } = useApi('GET /body', {}, {});
  const [first, ...older] = data?.items ?? [];
  const drop = (s: Snapshot) => <Confirm ask="This deletes these numbers for good." yes="Delete them" onYes={async () => { await api('DELETE /body/:id', {}, { id: s.id }); await refreshAll(); }}>Delete these numbers</Confirm>;
  return (
    <SubPage title="Your measurements" lead="Only the chest is used, to say how close a tee will sit. The rest is kept for you. Nothing here is ever sent to a shop or a chat.">
      {(!data || !unit) && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Opening your measurements" />)}
      {data && unit && !first && <><State title="Not measured yet">Start with your chest, around the fullest part. Everything else can wait.</State><BodyForm from={EMPTY} unit={unit} onDone={() => undefined} /></>}
      {unit && first && (
        <>
          <section className="part"><h2>{first.label}, {day(first.measuredOn)}</h2><Numbers of={first} unit={unit} /></section>
          <div className="folds">
            <Fold id="again" title="Measure again" hint="Keeps the older numbers as they were"><BodyForm key={first.id} from={only(first)} unit={unit} onDone={() => undefined} /></Fold>
            <Fold id="change" title="Correct these numbers" hint={first.label}><div className="stack wide"><BodyForm key={first.version} from={only(first)} change={first} unit={unit} onDone={() => undefined} />{drop(first)}</div></Fold>
            {older.map((s) => <Fold key={s.id} id={s.id} title={s.label} hint={day(s.measuredOn)}><div className="stack wide"><Numbers of={s} unit={unit} />{drop(s)}</div></Fold>)}
          </div>
        </>
      )}
    </SubPage>
  );
}
