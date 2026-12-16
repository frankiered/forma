'use client';

import { useState } from 'react';

export function Copy({ text, children, className = 'button quiet' }: { text: string; children: string; className?: string }) {
  const [state, setState] = useState<'' | 'done' | 'failed'>('');
  const copy = () => void navigator.clipboard.writeText(text).then(() => setState('done'), () => setState('failed'));
  return (
    <>
      <button type="button" className={className} onClick={copy}>{children}</button>
      <span role="status" className="small soft">{state === 'done' ? 'Copied' : state === 'failed' ? 'The browser did not allow copying. Select the text and copy it yourself.' : ''}</span>
    </>
  );
}
