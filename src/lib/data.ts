'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, createClient, type Params } from '@/contract/client';
import type { EndpointName, Input, Job, Output } from '@/contract/v1';
import { signInFor } from './links';

const OPEN_PAGES = ['/sign-in', '/offline'];
const client = createClient();

/** Every call to the API. A session that has ended sends the person to sign in, then back to this page. */
export const api: typeof client = async (name, input, params, options) => {
  try {
    return await client(name, input, params, options);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && name !== 'POST /auth/verify' && !OPEN_PAGES.includes(location.pathname)) {
      location.assign(signInFor(`${location.pathname}${location.search}${location.hash}`));
    }
    throw error;
  }
};
export const sayProblem = (error: unknown): string => (error instanceof ApiError ? error.message : 'Something went wrong. Try again.');

// What has been read, kept in memory for this visit -------------------------------------
type ReadName = Extract<EndpointName, `GET ${string}`>;
interface Entry { data?: unknown; error?: ApiError; at: number; busy: boolean }
const EMPTY: Entry = { at: 0, busy: false };
const entries = new Map<string, Entry>();
const readers = new Map<string, { count: number; load: () => Promise<void> }>();
const watchers = new Set<() => void>();
const write = (key: string, entry: Entry) => {
  entries.set(key, entry);
  watchers.forEach((w) => w());
};
const subscribe = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};
const keyOf = (name: string, input: unknown, id?: string) => JSON.stringify([name, id ?? '', input]);

async function load<N extends ReadName>(key: string, name: N, input: Input<N>, params: Params<N>) {
  const before = entries.get(key) ?? EMPTY;
  if (before.busy) return;
  write(key, { ...before, busy: true });
  try {
    const data = await api(name, input, params);
    write(key, { data, at: Date.now(), busy: false });
  } catch (error) {
    const known = error instanceof ApiError ? error : new ApiError(0, 'failed', sayProblem(error));
    write(key, { ...(entries.get(key) ?? before), error: known, busy: false });
  }
}

export interface Reading<T> { data: T | undefined; error: ApiError | undefined; at: number; reload: () => Promise<void> }
/** Reads once, shares the answer between components, and reads again when something changed. Old data stays while a new read fails. */
export function useApi<N extends ReadName>(name: N | null, input: Input<N>, params: Params<N>): Reading<Output<N>> {
  const key = keyOf(name ?? '', input, params.id);
  const entry = useSyncExternalStore(subscribe, () => entries.get(key) ?? EMPTY, () => EMPTY);
  const latest = useRef({ name, input, params });
  latest.current = { name, input, params };
  const reload = useCallback(async () => {
    const { name: n, input: i, params: p } = latest.current;
    if (n) await load(key, n, i, p);
  }, [key]);
  useEffect(() => {
    if (!latest.current.name) return;
    const reader = readers.get(key) ?? { count: 0, load: reload };
    readers.set(key, { count: reader.count + 1, load: reload });
    if (Date.now() - (entries.get(key)?.at ?? 0) > 4000) void reload();
    return () => {
      const r = readers.get(key);
      if (r && r.count > 1) readers.set(key, { ...r, count: r.count - 1 });
      else readers.delete(key);
    };
  }, [key, reload]);
  return { data: entry.data as Output<N> | undefined, error: entry.error, at: entry.at, reload };
}

/** Puts an answer in place without asking again, after a change that returned the new record. */
export function remember<N extends ReadName>(name: N, input: Input<N>, params: Params<N>, data: Output<N>) {
  write(keyOf(name, input, params.id), { data, at: Date.now(), busy: false });
}
/** Reads everything on screen again, and forgets the age of the rest. */
export async function refreshAll() {
  for (const [key, e] of entries) if (!readers.has(key)) entries.set(key, { ...e, at: 0 });
  await Promise.all([...readers.values()].map((r) => r.load()));
}
export const forgetAll = () => entries.clear();

// Doing something -------------------------------------------------------------------------
export function useTask() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setProblem('');
    try {
      return await work();
    } catch (error) {
      setProblem(sayProblem(error));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { run, busy, problem, setProblem };
}

const LIVE: Job['status'][] = ['queued', 'running', 'waiting'];
export const isActive = (job: Job | undefined): boolean => !!job && LIVE.includes(job.status);
/** Asks again every two seconds while work is going on, in case live updates are not. */
export function usePoll(active: boolean, reload: () => Promise<void>) {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void reload(), 2000);
    return () => clearInterval(timer);
  }, [active, reload]);
}

const online = { on: (w: () => void) => {
  window.addEventListener('online', w);
  window.addEventListener('offline', w);
  return () => {
    window.removeEventListener('online', w);
    window.removeEventListener('offline', w);
  };
} };
export const useOnline = (): boolean => useSyncExternalStore(online.on, () => navigator.onLine, () => true);
export const usePreferences = () => useApi('GET /preferences', {}, {}).data;
export const useUnit = () => usePreferences()?.unit ?? 'cm';
