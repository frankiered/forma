import { describe, expect, test } from 'vitest';
import type { SearchJobResult } from '@/server/services/ports';
import { promising } from '@/server/search/promising';
import { parseRequest } from '@/server/search/query';
import { search, type Part, type PartResult } from '../../../supabase/functions/retrieve/search';

const link = (title: string, slug = title.toLowerCase().replaceAll(' ', '-')) => ({ url: `https://shop.example/products/${slug}`, title });
const order = (request: string, ...titles: string[]) => promising(titles.map((t) => link(t)), parseRequest(request)).map((c) => c.title);

describe('which links are opened first', () => {
  test('the words of the request decide, and equal links keep the order of the shop', () => {
    expect(order('navy linen tee', 'Red Cotton Tee', 'Plain Tee', 'Navy Tee', 'Navy Linen Tee', 'Other Tee')).toEqual(['Navy Linen Tee', 'Navy Tee', 'Plain Tee', 'Other Tee', 'Red Cotton Tee']);
  });
  test('another kind of garment is not opened at all', () => {
    expect(order('white linen shirt', 'Linen Crew T-Shirt', 'Linen Shirt', 'Chino Pants', 'The Weekender')).toEqual(['Linen Shirt', 'The Weekender']);
  });
  test('the address counts when the name says nothing', () => {
    const q = parseRequest('navy tee');
    expect(promising([link('Clive 3323', 'clive-3323-tee-black'), link('Clive 3323', 'clive-3323-tee-navy')], q).map((c) => c.url)).toEqual(['https://shop.example/products/clive-3323-tee-navy', 'https://shop.example/products/clive-3323-tee-black']);
  });
  test('a shop that writes "T Shirt" sells tees too', () => expect(order('navy tee', 'Broken In T Shirt', 'Oxford Shirt')).toEqual(['Broken In T Shirt']));
  test('a broken address does no harm', () => expect(promising([{ url: 'https://shop.example/%E0%A4%A', title: 'Tee' }], parseRequest('navy tee'))).toHaveLength(1));
});

describe('a search over many stores', () => {
  const query = parseRequest('navy tee');
  const plan = (n: number) => ({ ask: Array.from({ length: n }, (_, i) => `store${i}`), openAtStore: [], domains: [], messages: [] });
  const product = (url: string) => ({ url, title: url }) as unknown as SearchJobResult['products'][number];
  const answer = (id: string, over: Partial<PartResult> = {}) => ({ products: [product(`https://${id}.example/1`)], unverified: [], messages: [], dropped: 0, links: 1, ...over });
  const run = (n: number, part: (p: Part) => Promise<PartResult>, signal = new AbortController().signal) => {
    const steps: { n: number; message: string }[] = [];
    return search(query, plan(n), { services: false, signal, part, found: async (r, message) => void steps.push({ n: r.products.length, message }) }).then((result) => ({ result, steps }));
  };

  test('every store gets a request of its own, six at a time, and results come in as they are found', async () => {
    let now = 0;
    let most = 0;
    const asked: string[][] = [];
    const { result, steps } = await run(12, async (p) => {
      asked.push(p.ask);
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return answer(p.ask[0]!);
    });
    expect(asked).toEqual(plan(12).ask.map((id) => [id]));
    expect(most).toBe(6);
    expect(result.products).toHaveLength(12);
    expect(steps.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(steps.at(-1)!.message).toBe('Looked at 12 of 12 stores');
  });
  test('few pages from each of many stores, more from a single one', async () => {
    const pages = async (n: number) => {
      const seen: number[] = [];
      await run(n, async (p) => (seen.push(p.pages), answer(p.ask[0]!)));
      return [...new Set(seen)];
    };
    expect([await pages(12), await pages(4), await pages(1)]).toEqual([[3], [6], [8]]);
  });
  test('one that breaks is named by its store and the others still count', async () => {
    const { result } = await run(3, async (p) => {
      if (p.ask[0] === 'store1') throw new Error('cut off');
      return answer(p.ask[0]!);
    });
    expect(result.products).toHaveLength(2);
    expect(result.messages).toEqual(['store1 could not be searched this time.']);
  });
  test('pages that did not match are counted once for all stores', async () => {
    const { result } = await run(3, async (p) => answer(p.ask[0]!, { products: [], dropped: 2 }));
    expect(result.messages).toEqual(['6 pages were read and did not match your filters.']);
  });
  test('stores that offered nothing are named, so silence is never mistaken for a full search', async () => {
    const { result } = await run(4, async (p) => answer(p.ask[0]!, p.ask[0] === 'store0' ? {} : { products: [], links: 0 }));
    expect(result.messages).toEqual(['store1, store2 and store3 had no tee to offer for these words.']);
    expect(JSON.stringify(result)).not.toContain('links');
  });
  test('the same product from two stores’ lists is shown once', async () => {
    const { result } = await run(2, async () => answer('same'));
    expect(result.products).toHaveLength(1);
  });
  test('cancelling asks no further store', async () => {
    const stop = new AbortController();
    const asked: string[] = [];
    await run(12, async (p) => {
      asked.push(p.ask[0]!);
      stop.abort();
      return answer(p.ask[0]!);
    }, stop.signal);
    expect(asked.length).toBeLessThanOrEqual(6);
  });
});
