'use client';

import { useEffect, useRef, useState } from 'react';

/** A text field that keeps what was typed before the page had finished loading, which is easy to do on a slow phone. */
export function useTyped(before = '') {
  const [text, setText] = useState(before);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const early = field.current?.value;
    if (early) setText(early);
  }, []);
  return { text, setText, field };
}
