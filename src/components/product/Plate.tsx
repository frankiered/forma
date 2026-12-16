'use client';

import { useEffect, useRef, useState } from 'react';
import type { Cut } from '@/components/ui/Drawing';
import { Picture } from '@/components/ui/Picture';
import { Ribbon } from '@/components/ui/Ribbon';

interface ViewerProps { images: string[]; at: number; alt: string; onMove: (to: number) => void; onClose: () => void }
export function Viewer({ images, at, alt, onMove, onClose }: ViewerProps) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (box.current && !box.current.open) box.current.showModal();
  }, []);
  const step = (by: number) => onMove((at + by + images.length) % images.length);
  return (
    <dialog ref={box} className="viewer" aria-label={`${alt}, whole picture`} onCancel={(e) => { e.preventDefault(); onClose(); }} onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}>
      <img src={images[at]} alt={`${alt}, picture ${at + 1} of ${images.length}`} />
      <div className="tools">
        {images.length > 1 ? (
          <div className="row">
            <button type="button" className="plain" onClick={() => step(-1)}>Previous</button>
            <button type="button" className="plain" onClick={() => step(1)}>Next</button>
            <span className="small soft figures" role="status">{at + 1} of {images.length}</span>
          </div>
        ) : <span />}
        <button type="button" className="plain" onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}

/** The large photograph, with the others beneath it. Tapping shows it whole. */
export function Plate({ images, alt, saved, fresh, cut }: { images: string[]; alt: string; saved?: boolean; fresh?: boolean; cut: Cut }) {
  const [at, setAt] = useState(0);
  const [whole, setWhole] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const picture = <span className="mat">{saved && <Ribbon fresh={fresh} />}<Picture src={images[at]} alt="" eager cut={cut} /></span>;
  return (
    <div className="plate">
      {images.length ? <button ref={opener} type="button" className="open" aria-label={`${alt}. Show the whole picture`} onClick={() => setWhole(true)}>{picture}</button> : picture}
      {images.length > 1 && (
        <div className="thumbs" role="group" aria-label="Pictures">
          {images.map((src, i) => <button key={src} type="button" aria-pressed={i === at} aria-label={`Picture ${i + 1} of ${images.length}`} onClick={() => setAt(i)}><span className="mat"><img src={src} alt="" /></span></button>)}
        </div>
      )}
      {whole && <Viewer images={images} at={at} alt={alt} onMove={setAt} onClose={() => { setWhole(false); opener.current?.focus(); }} />}
    </div>
  );
}
