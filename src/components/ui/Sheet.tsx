'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/** Covers the page for one short task. The browser keeps the keyboard inside and Escape closes it. */
export function Sheet({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDialogElement>(null);
  const name = useId();
  useEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={box} className={`sheet ${className}`} aria-labelledby={name} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet-head"><h2 id={name}>{title}</h2><button type="button" className="plain" onClick={onClose}>Close</button></div>
      {children}
    </dialog>
  );
}
