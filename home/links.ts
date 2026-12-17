import { adapterFor, storeFor } from '@/retailers';
import type { Catalog, Job, Queue } from '../supabase/functions/retrieve/jobs';
import { pauseFor, type Pauses } from './pauses';
import { Refused, type ShopWindow } from './window';

const BEAT_MS = 20_000;
const YOURSELF = 'Open the page yourself and share it with Forma.';

export interface LinkWork { queue: Pick<Queue, 'beat' | 'complete' | 'fail'> & Pick<Catalog, 'savePage'>; shop: Pick<ShopWindow, 'product'>; pauses: Pauses; say(text: string): void }
/** One page that somebody opened in Forma and that only a real browser gets to see. */
export async function readLink(job: Job, { queue, shop, pauses, say }: LinkWork): Promise<void> {
  const url = new URL(job.url ?? 'about:blank');
  const store = storeFor(url);
  const adapter = adapterFor(url);
  if (!store?.retrieval.includes('browser') || !adapter.browser || job.kind === 'search') return void (await queue.fail(job, 'needs_page', `This shop is not read in a window. ${YOURSELF}`));
  if (pauses.until(store.id)) return void (await queue.fail(job, 'blocked', `${store.name} wants to be left alone for now. ${YOURSELF}`));
  const beating = setInterval(() => void queue.beat(job).catch(() => undefined), BEAT_MS);
  try {
    const sources = await shop.product(url.href, adapter.browser);
    const product = adapter.parse(sources, adapter.canonical(url), new Date().toISOString());
    if (!product.title || !product.retailer) return void (await queue.fail(job, 'not_a_product', 'No product was found on that page. Open the product itself, or enter it by hand.'));
    const chosen = adapter.chosen?.(new URL(job.payload.sharedUrl ?? url.href), product) ?? null;
    await queue.savePage(product.url, { ...product, evidence: [], rejected: [] });
    await queue.complete(job, { product, chosen });
    say(`${store.name}: ${product.title}, ${product.measurements.length} numbers.`);
  } catch (error) {
    if (error instanceof Refused) {
      pauseFor(pauses, store.id, error.retryAfterSeconds);
      say(`${error.message} ${store.name} is left alone for a day.`);
      return void (await queue.fail(job, 'blocked', `${error.message} ${YOURSELF}`));
    }
    await queue.fail(job, 'network', `The page could not be opened in the window. ${YOURSELF}`);
  } finally {
    clearInterval(beating);
  }
}
