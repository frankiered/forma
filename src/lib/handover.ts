import type { Job } from '@/contract/v1';

export type Device = 'iphone' | 'android' | 'computer';
/** Phones hand a page over in different ways than computers do. An iPad says it is a Mac, but a Mac has no touch screen. */
export function deviceOf(agent: string, touchPoints: number): Device {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return 'iphone';
  return /Android/.test(agent) ? 'android' : 'computer';
}

const place = (url: string | null) => {
  try {
    const u = new URL(url ?? '');
    return u.origin + u.pathname.replace(/\/$/, '');
  } catch {
    return null;
  }
};
type Seen = Pick<Job, 'id' | 'url' | 'createdAt' | 'status' | 'productId'>;
/** The piece that came in by hand after a shop refused the same page. */
export const arrivedSince = (refused: Seen, jobs: readonly Seen[]): string | null =>
  jobs.find((j) => j.id !== refused.id && j.status === 'done' && j.productId && j.createdAt > refused.createdAt && place(j.url) !== null && place(j.url) === place(refused.url))?.productId ?? null;
