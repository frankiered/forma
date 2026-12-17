import type { ReactNode } from 'react';
import type { ApiError } from '@/contract/client';
import { Drawing } from './Drawing';

/** A page with nothing to show still says what is going on and what to do. */
export function State({ title, children, actions, alert, plate }: { title: string; children?: ReactNode; actions?: ReactNode; alert?: boolean; /** An empty plate beside the words, for a page that will hold pictures. */ plate?: boolean }) {
  return (
    <section className={`state${plate ? ' plated' : ''}`} role={alert ? 'alert' : undefined}>
      {plate && <div className="mat"><Drawing /></div>}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div className="row">{actions}</div>}
    </section>
  );
}

export const Loading = ({ what }: { what: string }) => <p className="waiting" role="status">{what}</p>;

const TITLES: Partial<Record<ApiError['code'], string>> = {
  offline: 'No connection', not_found: 'This is not here any more', rate_limited: 'Too many requests for now', unavailable: 'Forma is resting', signed_out: 'You are signed out',
};
export function Trouble({ error, retry, children }: { error: ApiError; retry: () => void; children?: ReactNode }) {
  return (
    <State alert title={TITLES[error.code] ?? 'That did not work'} actions={<>{error.code !== 'not_found' && <button type="button" className="button quiet" onClick={retry}>Try again</button>}{children}</>}>
      {error.message}{error.retryAfter ? ` Wait ${error.retryAfter} seconds first.` : ''}
    </State>
  );
}

export const Problem = ({ text }: { text: string | undefined }) => (text ? <p className="problem" role="alert">{text}</p> : null);
export const Said = ({ children }: { children: ReactNode }) => <p className="said" role="status">{children}</p>;
