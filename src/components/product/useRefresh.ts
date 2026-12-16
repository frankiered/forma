'use client';

import { useEffect, useRef, useState } from 'react';
import type { Job } from '@/contract/v1';
import { api, isActive, useApi, usePoll, useTask } from '@/lib/data';

/** Reads a piece's page again at the shop and follows the job to its end. */
export function useRefresh(productId: string, onDone: () => Promise<unknown>) {
  const [id, setId] = useState<string | null>(null);
  const [ended, setEnded] = useState<Job | null>(null);
  const { run, busy, problem } = useTask();
  const { data: job, reload } = useApi(id ? 'GET /jobs/:id' : null, {}, { id: id ?? '' });
  const active = !!id && (!job || isActive(job));
  usePoll(active, reload);
  const finish = useRef(onDone);
  finish.current = onDone;
  useEffect(() => {
    if (!id || !job || isActive(job)) return;
    void finish.current().then(() => {
      setEnded(job);
      setId(null);
    });
  }, [id, job]);
  const start = () => void run(async () => {
    setEnded(null);
    setId((await api('POST /products/:id/refresh', {}, { id: productId }, { key: crypto.randomUUID() })).id);
  });
  return { active: active || busy, ended, problem: problem || (ended && ended.status !== 'done' ? ended.message : ''), start };
}
