'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Copy } from '@/components/ui/Copy';
import { Area, Check, Choice } from '@/components/ui/Field';
import { Loading, Problem, Said, State, Trouble } from '@/components/ui/State';
import type { Input, Output } from '@/contract/v1';
import { host } from '@/domain/words';
import { api, refreshAll, useApi, useTask } from '@/lib/data';
import { SubPage } from './SubPage';

type Provider = Input<'POST /ai/handoffs'>['provider'];
type Handoff = Output<'POST /ai/handoffs'>;
type Preview = Output<'POST /ai/handoffs/:id/answer'>;
const KEY = 'forma-handoff';
const MOST = 6;
const STATUS = { can_add: ['Can be added', 'works'], unverified: ['Not verified', 'care'], rejected: ['Left out', 'soft'] } as const;

/** Kept for this tab only, so the request is still here after a visit to the chat. */
const remembered = (): Handoff | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Handoff | null;
  } catch {
    return null;
  }
};

function Answer({ handoff, name }: { handoff: Handoff; name: string }) {
  const { run, busy, problem } = useTask();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [added, setAdded] = useState<number>();
  const read = () => void run(async () => {
    setAdded(undefined);
    const next = await api('POST /ai/handoffs/:id/answer', { text }, { id: handoff.id });
    setPreview(next);
    setChosen(next.items.filter((i) => i.status === 'can_add').map((i) => i.key));
  });
  const accept = () => void run(async () => {
    setAdded((await api('POST /ai/handoffs/:id/accept', { keys: chosen }, { id: handoff.id }, { key: crypto.randomUUID() })).added);
    await refreshAll();
  });
  return (
    <section className="step" aria-labelledby="answer">
      <h2 id="answer">Bring the answer back</h2>
      <div className="form">
        <Area label={`What ${name} answered`} hint="Copy the whole answer, with the block of JSON in it." rows={8} maxLength={60_000} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="button" disabled={busy || !text.trim()} onClick={read}>Check the answer</button>
        <Problem text={problem} />
        {preview && (
          <div className="stack wide" aria-live="polite">
            <div className="stack">
              <h3>{preview.kind === 'text' ? 'This is not the form that was asked for' : 'What was found'}</h3>
              {preview.note && <p className={preview.kind === 'text' ? 'care' : undefined}>{preview.note}</p>}
              <p className="small soft">Nothing is added yet. Whatever you add is marked as coming from a chat.</p>
            </div>
            <ul className="lines">{preview.items.map((i) => {
              const [word, tone] = STATUS[i.status];
              return (
                <li key={i.key}>
                  <Check className="what" disabled={i.status === 'rejected'} checked={chosen.includes(i.key)} onChange={(e) => setChosen(e.target.checked ? [...chosen, i.key] : chosen.filter((k) => k !== i.key))}>
                    {i.label}: {i.value}<br />
                    <span className="small"><span className={tone}>{word}.</span> <span className="soft">{i.why}{i.quote && ` “${i.quote}”`}</span></span>
                  </Check>
                  {host(i.sourceUrl) && <a className="small" href={i.sourceUrl} target="_blank" rel="noopener noreferrer">{host(i.sourceUrl)}</a>}
                </li>
              );
            })}</ul>
            {preview.suggestions.length > 0 && (
              <div className="stack"><h3>Other pieces it mentions</h3><ul className="lines">{preview.suggestions.map((s) => <li key={s.url}><span className="what">{s.title}<br /><span className="small">{s.why}</span></span><a className="small" href={`/share?url=${encodeURIComponent(s.url)}`}>Read it into Forma</a></li>)}</ul></div>
            )}
            {added === undefined ? <button type="button" className="button" disabled={busy || !chosen.length} onClick={accept}>{chosen.length === 1 ? 'Add this one' : `Add these ${chosen.length}`}</button> : <Said>{added === 1 ? 'One item was added.' : `${added} items were added.`} You can see and undo them under “Where each fact came from” on the piece.</Said>}
          </div>
        )}
      </div>
    </section>
  );
}

export function HandoffPage() {
  const q = useSearchParams();
  const { data: products, error, reload } = useApi('GET /products', {}, {});
  const { data: providers } = useApi('GET /ai', {}, {});
  const { run, busy, problem } = useTask();
  const [provider, setProvider] = useState<Provider>(q.get('with') === 'openai' ? 'openai' : 'anthropic');
  const [picked, setPicked] = useState<string[]>(() => q.getAll('product').slice(0, MOST));
  const [question, setQuestion] = useState('');
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [prompt, setPrompt] = useState('');
  useEffect(() => {
    const before = remembered();
    if (!before) return;
    setHandoff(before);
    setPrompt(before.prompt);
    setProvider(before.provider);
  }, []);
  const name = providers?.items.find((p) => p.id === (handoff?.provider ?? provider))?.name ?? (provider === 'openai' ? 'ChatGPT' : 'Claude');
  const write = () => void run(async () => {
    const next = await api('POST /ai/handoffs', { provider, productIds: picked, question }, {}, { key: crypto.randomUUID() });
    sessionStorage.setItem(KEY, JSON.stringify(next));
    setHandoff(next);
    setPrompt(next.prompt);
  });
  const again = () => {
    sessionStorage.removeItem(KEY);
    setHandoff(null);
  };
  return (
    <SubPage title="Ask a chat" up={['/profile/assistants', 'AI connections']} lead="You carry the question over and bring the answer back.">
      {!products && (error ? <Trouble error={error} retry={() => void reload()} /> : <Loading what="Reading your pieces" />)}
      {products?.items.length === 0 && <State title="There is nothing to ask about yet">Read a piece into Forma first. Then a chat can look for what the shop leaves out.</State>}
      {!!products?.items.length && !handoff && (
        <section className="step" aria-labelledby="pick">
          <h2 id="pick">Pick the pieces</h2>
          <div className="form">
            <Choice legend="Ask" name="provider" value={provider} onChange={setProvider} options={[{ value: 'anthropic', label: 'Claude' }, { value: 'openai', label: 'ChatGPT' }]} />
            <fieldset className="group"><legend>About which pieces? Up to six.</legend>
              <div className="picks">{products.items.map((p) => (
                <label key={p.id} className="pick-row">
                  <input type="checkbox" checked={picked.includes(p.id)} disabled={!picked.includes(p.id) && picked.length >= MOST} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
                  {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" /> : <span className="blank" />}
                  <span>{p.title}<br /><span className="small soft">{p.brand}{!p.url && '. No link, so a chat can only guess'}</span></span>
                </label>
              ))}</div>
            </fieldset>
            <Area label="Anything else you want to know?" hint="Optional. Write nothing here that you would not say in the chat itself." rows={3} maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} />
            <button type="button" className="button" disabled={busy || !picked.length} onClick={write}>Write the request</button>
            <Problem text={problem} />
          </div>
        </section>
      )}
      {handoff && (
        <>
          <section className="step" aria-labelledby="send">
            <h2 id="send">Copy it into {name}</h2>
            <div className="form">
              <Area label="The request" hint="Read it first. You can change anything." rows={12} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
              <div className="stack close small"><p>Left out on purpose:</p><ul className="marks soft">{handoff.leftOut.map((l) => <li key={l}>{l}</li>)}</ul></div>
              <div className="row"><Copy className="button" text={prompt}>Copy the request</Copy><a className="button quiet" href={handoff.openUrl} target="_blank" rel="noopener noreferrer">Open {name}</a></div>
              <p className="small soft">Paste it there, send it, and come back to this page with the answer. <button type="button" className="plain inline" onClick={again}>Start over with other pieces</button></p>
            </div>
          </section>
          <Answer key={handoff.id} handoff={handoff} name={name} />
        </>
      )}
    </SubPage>
  );
}
