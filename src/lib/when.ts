import { day } from '@/domain/words';

const CLOCK = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function moment(iso: string, now: Date): string {
  const at = new Date(iso);
  if (now.getTime() - at.getTime() < 90_000) return 'just now';
  // Node puts a narrow space before AM and PM.
  const clock = CLOCK.format(at).replace(/\s/g, ' ');
  const days = Math.round((midnight(now) - midnight(at)) / DAY);
  if (days <= 0) return `today at ${clock}`;
  if (days === 1) return `yesterday at ${clock}`;
  return days < 60 ? `${SHORT.format(at)}, ${days} days ago` : day(iso);
}

/** When a price or page was read, in words that make its age plain. */
export const readAt = (iso: string | null, now = new Date()): string => (iso ? `Read ${moment(iso, now)}` : 'Never read');
/** How fresh the prices on a whole page are, told by the oldest of them. */
export function checkedSince(times: (string | null)[], now = new Date()): string {
  const oldest = times.flatMap((t) => (t ? [Date.parse(t)] : [])).sort((a, b) => a - b)[0];
  if (oldest === undefined) return '';
  const said = moment(new Date(oldest).toISOString(), now);
  return `Prices and stock are from ${said === 'just now' ? 'this minute' : said}${times.length > 1 && said !== 'just now' ? ' or later' : ''}.`;
}
export const updatedAt = (at: number, now = new Date()): string => `Last updated ${moment(new Date(at).toISOString(), now)}`;
