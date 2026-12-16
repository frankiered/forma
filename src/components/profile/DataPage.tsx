'use client';

import { useState, type FormEvent } from 'react';
import { Field, readForm, Select } from '@/components/ui/Field';
import { Problem, Said } from '@/components/ui/State';
import type { Input, Output } from '@/contract/v1';
import { localDay, spoken } from '@/domain/words';
import { api, forgetAll, refreshAll, useTask } from '@/lib/data';
import { forgetDevice } from '@/lib/offline/saved';
import { SubPage } from './SubPage';

type Mode = Input<'POST /import'>['mode'];
type Trial = Output<'POST /import'> & { mode: Mode; file: unknown };
const WORDS = 'delete everything';

/** Nothing of yours stays behind on this device. */
async function leave() {
  await forgetDevice();
  forgetAll();
  location.assign('/sign-in');
}

function Export() {
  const { run, busy, problem } = useTask();
  const [done, setDone] = useState(false);
  const take = () => void run(async () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await api('GET /export', {}, {}), null, 1)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `forma-${localDay()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setDone(true);
  });
  return (
    <div className="stack">
      <p>One file with your measurements, wardrobe, pieces, log and settings. It is readable by anyone who has it, so keep it somewhere private.</p>
      <div className="row"><button type="button" className="button quiet" disabled={busy} onClick={take}>{busy ? 'Gathering it' : 'Download the file'}</button>{done && <Said>The file is in your downloads.</Said>}</div>
      <Problem text={problem} />
    </div>
  );
}

function Restore() {
  const { run, busy, problem, setProblem } = useTask();
  const [trial, setTrial] = useState<Trial>();
  const [done, setDone] = useState(0);
  const look = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const mode = readForm(form).mode as Mode;
    const picked = new FormData(form).get('file');
    void run(async () => {
      const text = picked instanceof File ? await picked.text() : '';
      let file: unknown;
      try {
        file = JSON.parse(text);
      } catch {
        return setProblem('That file cannot be read. Choose one that Forma made.');
      }
      setTrial({ ...(await api('POST /import', { mode, dryRun: true, file }, {})), mode, file });
    });
  };
  const restore = () => trial && void run(async () => {
    await api('POST /import', { mode: trial.mode, dryRun: false, file: trial.file }, {}, { key: crypto.randomUUID() });
    setTrial(undefined);
    setDone(done + 1);
    await refreshAll();
  });
  return (
    <form key={done} className="form" onSubmit={look} onChange={() => setTrial(undefined)}>
      <p>Read a Forma or FrankieFit file. You see what would change before anything does.</p>
      <div className="fields">
        <Field label="File" name="file" type="file" required accept="application/json,.json" />
        <Select label="How" name="mode" options={[['merge', 'Add what is missing'], ['replace', 'Replace everything I have']]} />
      </div>
      {!trial && <div className="row"><button className="button quiet" disabled={busy}>See what it would change</button>{done > 0 && <Said>Restored.</Said>}</div>}
      {trial && (
        <div className="stack wide" aria-live="polite">
          <table className="chart short"><caption>Nothing has changed yet.</caption>
            <thead><tr><td /><th scope="col">In the file</th><th scope="col">Would be added</th><th scope="col">Skipped</th></tr></thead>
            <tbody>{Object.entries(trial.counts).map(([what, c]) => <tr key={what}><th scope="row">{spoken(what)}</th><td>{c.found}</td><td>{c.added}</td><td>{c.skipped}</td></tr>)}</tbody>
          </table>
          {trial.problems.length > 0 && <ul className="marks small care">{trial.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          {trial.mode === 'replace' && <p className="care">This removes what you have now and puts the file in its place. Download your own file first if you are not sure.</p>}
          <div className="row"><button type="button" className="button" disabled={busy} onClick={restore}>{trial.mode === 'replace' ? 'Replace everything' : 'Add them'}</button><button type="button" className="plain" onClick={() => setTrial(undefined)}>Leave it</button></div>
        </div>
      )}
      <Problem text={problem} />
    </form>
  );
}

function SignOut() {
  const { run, busy, problem } = useTask();
  const out = (everywhere: boolean) => void run(async () => {
    await api('POST /auth/signout', { everywhere }, {});
    await leave();
  });
  return (
    <div className="stack">
      <p>Signing out also removes the saved pieces kept on this device for reading offline.</p>
      <div className="row"><button type="button" className="button quiet" disabled={busy} onClick={() => out(false)}>Sign out here</button><button type="button" className="button quiet" disabled={busy} onClick={() => out(true)}>Sign out everywhere</button></div>
      <Problem text={problem} />
    </div>
  );
}

function Delete() {
  const { run, busy, problem } = useTask();
  const [typed, setTyped] = useState('');
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        await api('DELETE /account', { confirm: WORDS }, {});
        await leave();
      });
    }}>
      <p>This removes your account with every measurement, piece, photo and note, on every device. It cannot be undone.</p>
      <Field label={`Type “${WORDS}” to go on`} autoComplete="off" autoCapitalize="none" value={typed} onChange={(e) => setTyped(e.target.value)} />
      <button className="button" disabled={busy || typed.trim().toLowerCase() !== WORDS}>Delete my account</button>
      <Problem text={problem} />
    </form>
  );
}

export function DataPage() {
  return (
    <SubPage title="Your data" lead="It belongs to you. Take it with you, or take it away.">
      <section className="step"><h2>Take it out</h2><Export /></section>
      <section className="step"><h2>Put it back</h2><Restore /></section>
      <section className="step"><h2>Sign out</h2><SignOut /></section>
      <section className="step"><h2>Delete it all</h2><Delete /></section>
    </SubPage>
  );
}
