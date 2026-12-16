import type { ReactNode } from 'react';

/** Pages that stand alone: signing in, comparing and the offline page. */
export default function PlainLayout({ children }: { children: ReactNode }) {
  return <main id="main">{children}</main>;
}
