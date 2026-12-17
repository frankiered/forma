import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Which stores are left alone, and until when. Null when a store may be opened. */
export interface Pauses { until(store: string): string | null; set(store: string, until: string): void }
const DAY_SECONDS = 24 * 3600;
export const pauseFor = (pauses: Pauses, store: string, seconds: number | null): void => pauses.set(store, new Date(Date.now() + Math.max(seconds ?? 0, DAY_SECONDS) * 1000).toISOString());

/** Kept in a file, because a refusal also counts after the program was closed and opened again. */
export function pausesIn(file: string): Pauses {
  let known: Record<string, string> = {};
  try { known = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>; } catch { /* nothing was ever refused */ }
  return {
    until: (store) => (known[store] && Date.parse(known[store]) > Date.now() ? known[store] : null),
    set(store, until) {
      known = { ...known, [store]: until };
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(known));
    },
  };
}
