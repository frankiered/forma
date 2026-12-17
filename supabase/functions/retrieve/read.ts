import * as cheerio from 'cheerio';
import { adapterFor } from '@/retailers';
import type { PageSource } from '@/retailers/contract';
import { visibleText } from '@/retailers/shared';
import { plain } from '@/server/import/facts';
import { importUrl } from '@/server/import/importUrl';
import type { ParsedProduct } from '@/server/import/types';
import { checkAddress } from '@/server/net/check';
import type { FetchResult, Net, ProblemCode } from '@/server/net/problem';
import type { PageResult } from '@/server/services/ports';
import type { JobCode } from './jobs';

export type Outcome = { ok: true; result: PageResult } | { ok: false; code: JobCode; message: string; /** For the log: what the shop sent in place of a product. */ about?: string };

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

const SECURITY = /access denied|denied access|forbidden|captcha|robot|human|security|unusual (traffic|activity)|just a moment|attention required|request unsuccessful|are you there/i;
const LITTLE_TEXT = 300;

/** What came back in a few words, for the log: the shop's host, the size and the page's title. Never the address. */
export function describePage(page: FetchResult, $ = cheerio.load(page.text)): { title: string; about: string } {
  const title = plain($('title').first().text()).slice(0, 80);
  return { title, about: `${new URL(page.url).host} ${Math.round(page.text.length / 1024)} KB ${JSON.stringify(title)}` };
}

/** A shop may send a data center something else than it sends a person. Then the link is fine, and the person can still share the page. */
function withoutProduct(page: FetchResult | undefined, message: string): Outcome {
  if (!page) return { ok: false, code: 'not_a_product', message };
  const $ = cheerio.load(page.text);
  const { title, about } = describePage(page, $);
  if (!SECURITY.test(title) && visibleText($).length >= LITTLE_TEXT) return { ok: false, code: 'not_a_product', message, about };
  return { ok: false, code: 'needs_page', message: 'The shop showed this tool an empty or security page instead of the product. Open the page yourself and share it.', about };
}

/** Reads one page over the network. */
export async function readPage(net: Net, url: string, o: { fresh?: boolean; light?: boolean; sharedUrl?: string | null }): Promise<Outcome> {
  let last: FetchResult | undefined;
  const watched: Net = { get: async (address, options) => (last = await net.get(address, options)) };
  const r = await importUrl(watched, url, { fresh: o.fresh, light: o.light });
  if (r.status === 'ok') return { ok: true, result: { product: r.product, chosen: chosenIn(o.sharedUrl, url, r.product) } };
  if (r.status === 'needs_browser') return { ok: false, code: 'needs_page', message: r.message };
  if (r.status === 'not_a_product') return withoutProduct(last, r.message);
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
