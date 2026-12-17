import { describe, expect, test, vi } from 'vitest';
import { readLink } from '../../../home/links';
import { Refused } from '../../../home/window';
import type { PageSource } from '@/retailers/contract';
import { zaraFixture, zaraGuide } from '../../../src/retailers/stores/zara/fixture';
import type { Job } from '../../../supabase/functions/retrieve/jobs';

const url = 'https://www.zara.com/us/en/demo-knit-tee-p99.html';
const job = (over: Partial<Job> = {}): Job => ({ id: 'j', lease: 'l', url, attempt: 1, kind: 'import', payload: { sharedUrl: `${url}?v1=3` }, ...over }) as Job;
function set(product: (url: string) => Promise<PageSource[]>) {
  const queue = { beat: vi.fn(async () => true), complete: vi.fn(async (_job: Job, _result: unknown) => true), fail: vi.fn(async (_job: Job, _code: string, _message: string) => 'failed' as string | null), savePage: vi.fn(async (_url: string, _product: unknown) => true) };
  const paused = new Map<string, string>();
  const opened: string[] = [];
  const shop = { product: (u: string) => { opened.push(u); return product(u); } };
  return { queue, paused, opened, go: (j = job()) => readLink(j, { queue, shop, pauses: { until: (s) => paused.get(s) ?? null, set: (s, at) => void paused.set(s, at) }, say: () => undefined }) };
}
const page = (text: string): PageSource[] => [{ url, text, kind: 'page' }];

describe('a link that waits for a browser', () => {
  test('is opened, read with its size guide, and handed back', async () => {
    const s = set(async () => page(zaraFixture(zaraGuide('cm'))));
    await s.go();
    const [, result] = s.queue.complete.mock.calls[0]! as [Job, { product: { title: string; url: string; measurements: unknown[] } }];
    expect(result.product).toMatchObject({ title: 'DEMO KNIT TEE', url });
    expect(result.product.measurements.length).toBeGreaterThan(0);
    expect(s.queue.savePage).toHaveBeenCalledWith(url, expect.objectContaining({ title: 'DEMO KNIT TEE', evidence: [] }));
    expect(s.queue.fail).not.toHaveBeenCalled();
  });
  test('a shop that asks for a person gets none from here, and the link goes back to its owner', async () => {
    const s = set(async () => { throw new Refused('Zara asked whether a person is there.'); });
    await s.go();
    expect(s.queue.fail).toHaveBeenCalledWith(expect.anything(), 'blocked', expect.stringMatching(/open the page yourself/i));
    expect(s.paused.has('zara')).toBe(true);
    await s.go();
    expect(s.opened).toHaveLength(1);
  });
  test('a page without a product, and a page that did not open', async () => {
    const empty = set(async () => page('<html><title>Zara</title></html>'));
    await empty.go();
    expect(empty.queue.fail).toHaveBeenCalledWith(expect.anything(), 'not_a_product', expect.any(String));
    const slow = set(async () => { throw new Error('net::ERR_TIMED_OUT at https://secret.example'); });
    await slow.go();
    expect(slow.queue.fail).toHaveBeenCalledWith(expect.anything(), 'network', expect.not.stringContaining('secret'));
  });
  test('a store whose record does not allow a browser is never opened', async () => {
    const s = set(async () => page(''));
    await s.go(job({ url: 'https://www.grailed.com/listings/1' }));
    expect(s.opened).toEqual([]);
    expect(s.queue.fail).toHaveBeenCalledWith(expect.anything(), 'needs_page', expect.any(String));
  });
});
