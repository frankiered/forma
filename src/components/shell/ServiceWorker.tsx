'use client';

import { useEffect } from 'react';

/** Keeps the empty shell on the device so Forma opens without a connection. It never stores an answer from the API. */
export function ServiceWorker() {
  useEffect(() => {
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return null;
}
