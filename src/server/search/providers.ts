import { z } from 'zod';
import { plain } from '../import/facts';
import { FetchProblem, type Net } from '../net/problem';
import { providerText, type ShoppingQuery } from './query';

export interface Candidate { url: string; title: string }
/** A source of product links. It is given a shopping request and nothing else. */
export interface SearchProvider {
  id: string;
  label: string;
  /** The service cannot be used without a credit card, so Forma never turns it on. */
  needsCard?: true;
  supports(q: ShoppingQuery): boolean;
  search(q: ShoppingQuery, net: Net, options?: { domains?: string[]; signal?: AbortSignal }): Promise<Candidate[]>;
}

function links(label: string, text: string, shape: z.ZodType<{ url: string; title: string }[]>): Candidate[] {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new FetchProblem('bad_type', `${label} sent an unreadable answer.`);
  }
  const parsed = shape.safeParse(body);
  if (!parsed.success) throw new FetchProblem('bad_type', `${label} sent an unexpected answer.`);
  return parsed.data.map((x) => ({ url: x.url, title: plain(x.title.slice(0, 300)) }));
}
const link = z.object({ url: z.string(), title: z.string() });

/**
 * Brave Search API. Brave requires a credit card on file (https://api-dashboard.search.brave.com/documentation/pricing, read 2026-12-16),
 * so nothing here turns it on.
 */
export const braveProvider = (key: string, base = 'https://api.search.brave.com'): SearchProvider => ({
  id: 'brave', label: 'Brave Search', needsCard: true, supports: () => true,
  async search(q, net) {
    const params = new URLSearchParams({ q: providerText(q), count: '12', country: 'us', search_lang: 'en', safesearch: 'strict' });
    const r = await net.get(`${base}/res/v1/web/search?${params}`, { api: true, headers: { 'X-Subscription-Token': key, accept: 'application/json' }, types: /json|html/i });
    return links('Brave Search', r.text, z.object({ web: z.object({ results: z.array(link) }).optional() }).transform((b) => b.web?.results ?? []));
  },
});

const TAVILY = 'https://api.tavily.com';
const TIMEOUT_MS = 15_000;
async function tavily(request: typeof fetch, path: string, key: string, body?: unknown, signal?: AbortSignal): Promise<string> {
  const limit = AbortSignal.timeout(TIMEOUT_MS);
  let r: Response;
  try {
    r = await request(`${TAVILY}${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: signal ? AbortSignal.any([signal, limit]) : limit, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (r.ok) return await r.text();
  } catch {
    throw limit.aborted ? new FetchProblem('timeout', 'The search service took too long to answer.') : new FetchProblem('network', 'The search service could not be reached.');
  }
  if (r.status === 401 || r.status === 403) throw new FetchProblem('blocked', 'The search service did not accept its key.');
  if (r.status === 429) throw new FetchProblem('rate_limited', 'The search service asked for fewer requests. Try again later.');
  if (r.status === 432 || r.status === 433) throw new FetchProblem('rate_limited', 'This month’s free searches are used up. They return next month.');
  throw new FetchProblem('bad_status', `The search service answered with an error (${r.status}).`);
}

/** Tavily Search, https://docs.tavily.com/documentation/api-reference/endpoint/search (read 2026-12-16). Links only: its text is not kept. */
export const tavilyProvider = (key: string, request: typeof fetch): SearchProvider => ({
  id: 'tavily', label: 'Web search', supports: () => true,
  async search(q, _net, { domains = [], signal } = {}) {
    const text = await tavily(request, '/search', key, {
      query: providerText(q), search_depth: 'basic', max_results: 12, include_domains: domains, include_answer: false, include_raw_content: false, include_images: false, auto_parameters: false,
    }, signal);
    return links('The search service', text, z.object({ results: z.array(link) }).transform((b) => b.results));
  },
});

const account = z.object({ account: z.object({ plan_usage: z.number(), plan_limit: z.number() }) });

/**
 * The web search that may be used now. It stays off without a key, and when the account has no included credits left:
 * a request beyond them could be charged if the account allows pay-as-you-go.
 */
export async function webSearch(config: { tavilyKey?: string }, request: typeof fetch): Promise<{ providers: SearchProvider[]; message: string | null }> {
  if (!config.tavilyKey) return { providers: [], message: 'Web search is off, so only stores that allow it are searched. Pasted links work as usual.' };
  try {
    const { plan_limit: limit, plan_usage: used } = account.parse(JSON.parse(await tavily(request, '/usage', config.tavilyKey))).account;
    if (limit - used < 1) return { providers: [], message: 'This month’s free searches are used up, so only stores that allow it are searched.' };
    return { providers: [tavilyProvider(config.tavilyKey, request)], message: null };
  } catch (error) {
    return { providers: [], message: `Web search is off for now. ${error instanceof FetchProblem ? error.message : 'It could not be confirmed that free searches are left.'}` };
  }
}
