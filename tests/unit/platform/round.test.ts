import { describe, expect, test, vi } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { storesWithLists } from '@/server/search/catalog';
import type { Catalog } from '../../../supabase/functions/retrieve/jobs';
import { refresh } from '../../../supabase/functions/retrieve/run';
import type { Part, PartResult } from '../../../supabase/functions/retrieve/search';

const good: PartResult = { products: [], unverified: [], messages: [], kept: 3 };
const catalog = (recent: Catalog['recent'] = async () => []): Catalog => ({ saveList: async () => 0, savePage: async () => true, recent });
function round(over: { recent?: Catalog['recent']; part?: (p: Part) => Promise<PartResult>; untilMs?: number } = {}) {
  const next = vi.fn(async (_: CategoryId[]) => undefined);
  const part = vi.fn(over.part ?? (async () => good));
  return { next, part, run: (garments: CategoryId[]) => refresh(garments, catalog(over.recent), { part, next, untilMs: over.untilMs }) };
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
  test('ends when nothing moves any more', async () => {
    const r = round({ recent: async () => { throw new Error('no answer'); } });
    await r.run(['polo']).catch(() => undefined);
    expect(r.next).not.toHaveBeenCalled();
  });
});
