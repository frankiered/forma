import { describe, expect, test, vi } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { storesWithLists } from '@/server/search/catalog';
import type { Catalog } from '../../../supabase/functions/retrieve/jobs';
import { MOST_A_TURN, MOST_PAGE_TURNS, readOn, refresh, type Rounds } from '../../../supabase/functions/retrieve/run';
import { doPart, type Part, type PartResult } from '../../../supabase/functions/retrieve/search';

const good: PartResult = { products: [], unverified: [], messages: [], kept: 3 };
/** Ten stores are due, whatever else is added to the registry. */
const ten = async (garment: string) => storesWithLists(garment as CategoryId).slice(10);
const catalog = (recent: Catalog['recent'] = ten): Catalog => ({ saveList: async () => 0, savePage: async () => true, recent, nextPages: async () => [] });
function round(over: { recent?: Catalog['recent']; part?: (p: Part) => Promise<PartResult>; untilMs?: number } = {}) {
  const next = vi.fn(async (_: CategoryId[]) => undefined);
  const part = vi.fn(over.part ?? (async () => good));
  return { next, part, run: (garments: CategoryId[]) => refresh(garments, catalog(over.recent), { part, next, untilMs: over.untilMs, turnMs: 0 }) };
}

describe('the daily round', () => {
  test('a garment that more stores list than one minute allows is read in two turns, without asking a store twice', async () => {
    const known = new Set<string>();
    const turns: string[][] = [];
    let garments: CategoryId[] = ['jacket'];
    expect(storesWithLists('jacket').length).toBeGreaterThan(MOST_A_TURN);
    while (garments.length && turns.length < 5) {
      const read: string[] = [];
      let left: CategoryId[] = [];
      await refresh(garments, catalog(async () => [...known]), { part: async (p) => { const { store } = (p as { list: { store: string } }).list; read.push(store); known.add(store); return good; }, next: async (g) => { left = g; }, turnMs: 0 });
      turns.push(read);
      garments = left;
    }
    expect(turns.map((t) => t.length)).toEqual([MOST_A_TURN, storesWithLists('jacket').length - MOST_A_TURN]);
    expect(turns.flat().sort()).toEqual([...storesWithLists('jacket')].sort());
  });
  test('reads a garment at every store and hands the others on', async () => {
    const r = round();
    expect(await r.run(['polo', 'shirt', 'jeans'])).toBe('polo: 10 of 10 lists');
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
    expect(r.part.mock.calls.length).toBeLessThan(10);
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

describe('the pages after the lists', () => {
  const at = (store: string, n: number) => `https://www.${store}.com/${{ shopbop: 'sample-tee/vp/v=1/', marrkt: 'products/sample-' }[store]}${n}.htm`;
  const shelf = (urls: string[]): Catalog => ({ ...catalog(), nextPages: vi.fn(async () => urls) });
  const pagesOf = (p: Part) => (p as { pages: string[] }).pages;
  test('opens a few pages of each store, one store in one part, and hands the next minute on', async () => {
    const next = vi.fn(async () => undefined);
    const read: string[][] = [];
    const c = shelf([at('shopbop', 1), at('shopbop', 2), at('marrkt', 1)]);
    const said = await readOn(3, [], c, { part: async (p) => { read.push(pagesOf(p)); return { ...good, kept: pagesOf(p).length }; }, next, turnMs: 0 });
    expect(read).toEqual([[at('shopbop', 1), at('shopbop', 2)], [at('marrkt', 1)]]);
    expect(next).toHaveBeenCalledWith(4, []);
    expect(said).toBe('3 of 3 pages');
  });
  test('a store that says no is left alone for the rest of the round', async () => {
    const next = vi.fn(async () => undefined);
    const c = shelf([at('shopbop', 1), at('marrkt', 1)]);
    const said = await readOn(0, ['ssense'], c, { part: async (p) => (pagesOf(p)[0]!.includes('shopbop') ? { ...good, kept: 0, refused: 'rate_limited' } : good), next, turnMs: 0 });
    expect(said).toContain('no from shopbop: rate_limited');
    expect(next).toHaveBeenCalledWith(1, ['ssense', 'shopbop']);
    const asked = vi.mocked(c.nextPages).mock.calls[0]![0];
    expect(asked).not.toContain('ssense');
  });
  test('ends when nothing is left to open, and never goes on for ever', async () => {
    const next = vi.fn(async () => undefined);
    await readOn(0, [], shelf([]), { part: async () => good, next, turnMs: 0 });
    await readOn(MOST_PAGE_TURNS - 1, [], shelf([at('marrkt', 1)]), { part: async () => good, next, turnMs: 0 });
    expect(next).not.toHaveBeenCalled();
  });
  test('a part that breaks costs only its own pages', async () => {
    const next = vi.fn(async () => undefined);
    await readOn(0, [], shelf([at('shopbop', 1), at('marrkt', 1)]), { part: async (p) => { if (pagesOf(p)[0]!.includes('shopbop')) throw new Error('stopped'); return good; }, next, turnMs: 0 });
    expect(next).toHaveBeenCalledWith(1, []);
  });
  test('a page is written down as tried before it is opened, so one that stops the worker does not come back first', async () => {
    const steps: string[] = [];
    const c: Catalog = { ...catalog(), savePage: async (url, product) => { steps.push(`${product ? 'kept' : 'tried'} ${url}`); return true; } };
    const net = { get: async (url: string) => { steps.push(`opened ${url}`); throw new Error('the worker was stopped'); } };
    await doPart({ pages: [at('marrkt', 1)] }, { net, catalog: c, providers: [], signal: AbortSignal.timeout(5000) }).catch(() => undefined);
    expect(steps.slice(0, 2)).toEqual([`tried ${at('marrkt', 1)}`, expect.stringMatching(/^opened /)]);
  });
  test('follows the last garment of the daily round', async () => {
    const pages = vi.fn(async () => undefined);
    const next = vi.fn(async () => undefined);
    await refresh(['polo', 'shirt'], catalog(), { part: async () => good, next, pages, turnMs: 0 });
    expect(pages).not.toHaveBeenCalled();
    await refresh(['shirt'], catalog(), { part: async () => good, next, pages, turnMs: 0 });
    expect(pages).toHaveBeenCalledOnce();
  });
});
