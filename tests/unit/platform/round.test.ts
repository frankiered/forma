import { describe, expect, test, vi } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { storesWithLists } from '@/server/search/catalog';
import type { Catalog } from '../../../supabase/functions/retrieve/jobs';
import { refresh, type Rounds } from '../../../supabase/functions/retrieve/run';
import type { Part, PartResult } from '../../../supabase/functions/retrieve/search';

const good: PartResult = { products: [], unverified: [], messages: [], kept: 3 };
const catalog = (recent: Catalog['recent'] = async () => []): Catalog => ({ saveList: async () => 0, savePage: async () => true, recent });
function round(over: { recent?: Catalog['recent']; part?: (p: Part) => Promise<PartResult>; untilMs?: number } = {}) {
  const next = vi.fn(async (_: CategoryId[]) => undefined);
  const part = vi.fn(over.part ?? (async () => good));
  return { next, part, run: (garments: CategoryId[]) => refresh(garments, catalog(over.recent), { part, next, untilMs: over.untilMs, turnMs: 0 }) };
}

describe('the daily round', () => {
  test('reads a garment at every store and hands the others on', async () => {
    const r = round();
    const all = storesWithLists('polo').length;
    expect(await r.run(['polo', 'shirt', 'jeans'])).toBe(`polo: ${all} of ${all} lists`);
    expect(r.next.mock.calls).toEqual([[['shirt', 'jeans']]]);
  });
  test('goes on with the other garments when the database does not answer or every store fails', async () => {
    const silent = round({ recent: async () => { throw new Error('no answer'); } });
    await silent.run(['polo', 'shirt']).catch(() => undefined);
    expect(silent.next.mock.calls).toEqual([[['shirt']]]);
    const broken = round({ part: async () => { throw new Error('stopped'); } });
    expect(await broken.run(['polo', 'shirt'])).toContain('polo: 0 of');
    expect(broken.next.mock.calls).toEqual([[['shirt']]]);
  });
  test('when its time is up, the stores that are left come first in the next request', async () => {
    const r = round({ untilMs: 0, part: async () => new Promise((done) => setTimeout(() => done(good), 5)) });
    await r.run(['polo', 'shirt']);
    expect(r.part.mock.calls.length).toBeLessThan(storesWithLists('polo').length);
    expect(r.next.mock.calls).toEqual([[['polo', 'shirt']]]);
  });
  test('when the platform ends this worker, the rest goes to a fresh one at once, and only once', async () => {
    const next = vi.fn(async (_: CategoryId[]) => undefined);
    const rounds: Rounds = new Set();
    let begun = 0;
    const part = async () => {
      if (++begun === 8) for (const leave of rounds) await leave();
      return good;
    };
    await refresh(['polo', 'shirt'], catalog(), { part, next, rounds, turnMs: 0 });
    expect(next.mock.calls).toEqual([[['polo', 'shirt']]]);
    expect(begun).toBeLessThan(storesWithLists('polo').length);
    expect(rounds.size).toBe(0);
  });
  test('a worker that ends before its first list passes on everything', async () => {
    const next = vi.fn(async (_: CategoryId[]) => undefined);
    const rounds: Rounds = new Set();
    const recent = async () => { for (const leave of rounds) await leave(); return []; };
    await refresh(['polo', 'shirt'], catalog(recent), { part: async () => good, next, rounds, turnMs: 0 });
    expect(next.mock.calls).toEqual([[['polo', 'shirt']]]);
  });
  test('takes its time between two garments, because the platform counts the calls of a chain by the minute', async () => {
    const at: number[] = [];
    const began = Date.now();
    await refresh(['polo', 'shirt'], catalog(), { part: async () => good, next: async () => void at.push(Date.now() - began), turnMs: 120 });
    expect(at[0]).toBeGreaterThanOrEqual(115);
    // Where every list is recent there were no calls, so there is nothing to wait for.
    const quick = Date.now();
    await refresh(['polo', 'shirt'], catalog(async () => storesWithLists('polo')), { part: async () => good, next: async () => undefined, turnMs: 5000 });
    expect(Date.now() - quick).toBeLessThan(1000);
  });
  test('ends when nothing moves any more', async () => {
    const r = round({ recent: async () => { throw new Error('no answer'); } });
    await r.run(['polo']).catch(() => undefined);
    expect(r.next).not.toHaveBeenCalled();
  });
});
