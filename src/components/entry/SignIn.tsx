'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BRAND } from '@/brand';
import { Field } from '@/components/ui/Field';
import { Problem } from '@/components/ui/State';
import { api, useTask } from '@/lib/data';
import { afterSignIn, safeNext, sharedLink } from '@/lib/links';
import { heldLink, holdLink } from '@/lib/pending';
import { useTyped } from '@/lib/useTyped';

const PAUSE = 30;

export function SignIn() {
  const { run, busy, problem, setProblem } = useTask();
  const { text: email, setText: setEmail, field: address } = useTyped();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const digits = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Phones may close this page while the email is read, so a shared link is put aside right away.
    const next = new URL(safeNext(new URLSearchParams(location.search).get('next')), location.origin);
    const link = next.pathname === '/share' ? sharedLink(next.searchParams) : null;
    if (link) holdLink(link);
  }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  useEffect(() => {
    if (sent) digits.current?.focus();
  }, [sent]);

  const ask = async () => {
    const done = await run(() => api('POST /auth/code', { email: email.trim() }, {}));
    if (!done) return;
    setSent(true);
    setCode('');
    setWait(PAUSE);
  };
  const check = async (value: string) => {
    const done = await run(() => api('POST /auth/verify', { email: email.trim(), code: value, client: 'web' }, {}));
    if (!done) {
      setCode('');
      return digits.current?.focus();
    }
    location.assign(afterSignIn(location.search, location.hash, heldLink()));
  };
  const type = (text: string) => {
    const value = text.replace(/\D/g, '').slice(0, 6);
    setCode(value);
    setProblem('');
    if (value.length === 6 && !busy) void check(value);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!sent) void ask();
    else if (code.length === 6) void check(code);
    else setProblem('The code has six digits.');
  };

  return (
    <div className="cover">
      <img className="cover-cloth" src="/cover.webp" alt="" />
      <div className="cover-words">
        <h1>{BRAND.name}</h1>
        <p className="line">{BRAND.line}</p>
        <form className="stack wide" onSubmit={submit} noValidate={sent}>
          {!sent ? (
            <>
              <Field ref={address} label="Email" type="email" name="email" autoComplete="email" inputMode="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="button" disabled={busy}>{busy ? 'Sending' : 'Email me a code'}</button>
            </>
          ) : (
            <>
              <p role="status">If {email.trim()} is invited, a code is on its way there. It works for a few minutes.</p>
              <label className="field"><span className="name">Six digits from the email</span>
                <input ref={digits} className="digits" name="code" value={code} onChange={(e) => type(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" aria-invalid={problem ? true : undefined} readOnly={busy} />
              </label>
              <div className="row">
                <button className="button" disabled={busy}>{busy ? 'Checking' : 'Sign in'}</button>
                <button type="button" className="plain" disabled={busy || wait > 0} onClick={() => void ask()}>{wait ? `Send another in ${wait}` : 'Send another code'}</button>
              </div>
              <button type="button" className="plain" onClick={() => { setSent(false); setProblem(''); }}>Use a different address</button>
            </>
          )}
          <Problem text={problem} />
        </form>
        <p className="fine soft">Forma is private. Only invited addresses receive a code.</p>
      </div>
    </div>
  );
}
