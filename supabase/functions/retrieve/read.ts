import { adapterFor } from '@/retailers';
import type { PageSource } from '@/retailers/contract';
import { importUrl } from '@/server/import/importUrl';
import type { ParsedProduct } from '@/server/import/types';
import { checkAddress } from '@/server/net/check';
import type { Net, ProblemCode } from '@/server/net/problem';
import type { PageResult } from '@/server/services/ports';
import type { JobCode } from './jobs';

export type Outcome = { ok: true; result: PageResult } | { ok: false; code: JobCode; message: string };

/** Only what may go better the next time ends as `network`, because the queue tries that once more. */
const CODES: Record<ProblemCode, JobCode> = {
  blocked: 'blocked', robots: 'robots', not_found: 'not_found', rate_limited: 'rate_limited', timeout: 'network', network: 'network', bad_status: 'network', offline: 'network',
  too_large: 'needs_page', bad_redirect: 'needs_page', bad_type: 'not_a_product', unsafe_url: 'not_a_product',
};

/** The color and size the shared link pointed at. The link is the person's own text, so a broken one only means no choice. */
function chosenIn(shared: string | null | undefined, url: string, product: ParsedProduct): PageResult['chosen'] {
  const link = shared && URL.canParse(shared) ? new URL(shared) : new URL(url);
  return adapterFor(link).chosen?.(link, product) ?? null;
}

/** Reads one page over the network. */
export async function readPage(net: Net, url: string, o: { fresh?: boolean; light?: boolean; sharedUrl?: string | null }): Promise<Outcome> {
  const r = await importUrl(net, url, { fresh: o.fresh, light: o.light });
  if (r.status === 'ok') return { ok: true, result: { product: r.product, chosen: chosenIn(o.sharedUrl, url, r.product) } };
  if (r.status === 'needs_browser') return { ok: false, code: 'needs_page', message: r.message };
  if (r.status === 'not_a_product') return { ok: false, code: 'not_a_product', message: r.message };
  return { ok: false, code: CODES[r.code], message: r.message };
}

/** Reads sources that a browser on a computer has already collected. */
export function readSources(url: string, sources: PageSource[], o: { sharedUrl?: string | null }): Outcome {
  const adapter = adapterFor(checkAddress(url));
  const canonical = adapter.canonical(new URL(url));
  const landed = checkAddress(sources.find((s) => s.kind === 'page')?.url ?? canonical);
  const product = adapter.parse(sources, adapterFor(landed).id === adapter.id ? adapter.canonical(landed) : canonical, new Date().toISOString());
  if (!product.title || !product.retailer) return { ok: false, code: 'not_a_product', message: 'No product was found on that page. Open the product itself, or enter it by hand.' };
  return { ok: true, result: { product, chosen: chosenIn(o.sharedUrl, url, product) } };
}
