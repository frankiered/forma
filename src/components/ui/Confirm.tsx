'use client';

import { useState, type ReactNode } from 'react';
import { useTask } from '@/lib/data';
import { Problem } from './State';

/** Asks once more in place, in words that say what will happen. */
export function Confirm({ ask, yes, onYes, children }: { ask: string; yes: string; onYes: () => Promise<unknown>; children: ReactNode }) {
  const [asking, setAsking] = useState(false);
  const { run, busy, problem } = useTask();
  if (!asking) return <button type="button" className="plain" onClick={() => setAsking(true)}>{children}</button>;
  return (
    <div className="stack" role="group" aria-label={yes}>
      <p>{ask}</p>
      <div className="row">
        <button type="button" className="button" disabled={busy} autoFocus onClick={() => void run(onYes)}>{yes}</button>
        <button type="button" className="plain" onClick={() => setAsking(false)}>Keep it</button>
      </div>
      <Problem text={problem} />
    </div>
  );
}
