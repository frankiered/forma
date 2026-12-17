'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A section that stays folded until it is wanted. A link to its id opens it. Its content is only built once opened. */
export function Fold({ id, title, hint, broad, unfolded = false, children }: { id: string; title: string; hint?: string; broad?: boolean; unfolded?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(unfolded);
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const look = () => {
      if (location.hash !== `#${id}`) return;
      setOpen(true);
      requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'start' }));
    };
    look();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, [id]);
  return (
    <details ref={box} id={id} className="fold" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</summary>
      {open && <div className={`fold-body${broad ? ' broad' : ''}`}>{children}</div>}
    </details>
  );
}
