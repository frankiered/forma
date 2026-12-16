import { adapterFor } from '@/retailers';
import { checkAddress } from '../net/check';
import { FetchProblem, type Net, type ProblemCode } from '../net/problem';
import type { ParsedProduct } from './types';

export type ImportResult =
  | { status: 'ok'; product: ParsedProduct }
  | { status: 'needs_browser'; url: string; retailer: string; message: string }
  | { status: 'not_a_product'; url: string; message: string }
  | { status: 'failed'; url: string; code: ProblemCode; message: string };

/** Reads one product page. Nothing is stored here, and failures come back as plain explanations. */
export async function importUrl(net: Net, raw: string, options: { light?: boolean; fresh?: boolean; allowHosts?: string[] } = {}): Promise<ImportResult> {
  try {
    const url = checkAddress(raw, options.allowHosts);
    const adapter = adapterFor(url);
    const canonical = adapter.canonical(url);
    if (!adapter.read) {
      return { status: 'needs_browser', url: canonical, retailer: adapter.label, message: `${adapter.label} only shows products to a real browser. Share the page from your browser, or paste the size chart.` };
    }
    const sources = await adapter.read(net, canonical, options);
    // A shop may send an old link to a different product. File the result under the page that was really read.
    const landed = checkAddress(sources.find((s) => s.kind === 'page')?.url ?? canonical, options.allowHosts);
    const product = adapter.parse(sources, adapterFor(landed).id === adapter.id ? adapter.canonical(landed) : canonical, new Date().toISOString());
    if (!product.title || !product.retailer) return { status: 'not_a_product', url: canonical, message: 'No product was found on that page. Open the product itself, or enter it by hand.' };
    return { status: 'ok', product };
  } catch (error) {
    if (error instanceof FetchProblem) return { status: 'failed', url: raw, code: error.code, message: error.message };
    throw error;
  }
}
