import Link from 'next/link';
import type { ReactNode } from 'react';

/** A page inside Profile: the way back, its name, and a line about what it is for. */
export function SubPage({ title, lead, up = ['/profile', 'Profile'], children }: { title: string; lead?: ReactNode; up?: [string, string]; children: ReactNode }) {
  return (
    <div className="page sub">
      <Link className="back" href={up[0]}>{up[1]}</Link>
      <div className="page-head"><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}</div>
      {children}
    </div>
  );
}
