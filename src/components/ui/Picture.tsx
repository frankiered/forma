'use client';

import { useEffect, useRef, useState } from 'react';
import { Drawing, type Cut } from './Drawing';

interface Props { src: string | null | undefined; alt: string; eager?: boolean; cut?: Cut }

/** A photograph filling its 4 by 5 mat. Without one, a plain drawing stands in and says so. */
export function Picture({ src, alt, eager, cut }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const image = useRef<HTMLImageElement>(null);
  // The picture can fail before this code starts listening.
  useEffect(() => {
    const i = image.current;
    if (i?.complete && !i.naturalWidth) setFailed(src ?? null);
  }, [src]);
  if (src && failed !== src) return <img ref={image} src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(src)} />;
  return (
    <>
      <Drawing cut={cut} />
      <span className="none">{src ? 'The picture did not load' : 'No picture yet'}</span>
    </>
  );
}
