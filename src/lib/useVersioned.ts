'use client';

import { useState } from 'react';
import { ApiError } from '@/contract/client';
import { useTask } from './data';

interface Clash<T> { current: T; work: (version: number) => Promise<T>; done: (record: T) => void }

/** Saves a change to a record. When someone changed it first, the newer one comes back and the person decides. */
export function useVersioned<T extends { version: number }>() {
  const task = useTask();
  const [clash, setClash] = useState<Clash<T> | null>(null);
  const save = (version: number, work: Clash<T>['work'], done: Clash<T>['done']) => task.run(async () => {
    try {
      const record = await work(version);
      setClash(null);
      done(record);
      return record;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'conflict' || !error.current) throw error;
      setClash({ current: error.current as T, work, done });
      return undefined;
    }
  });
  return {
    ...task, save, clash: clash?.current ?? null,
    keepMine: () => clash && void save(clash.current.version, clash.work, clash.done),
    keepNewer: () => {
      clash?.done(clash.current);
      setClash(null);
    },
  };
}
