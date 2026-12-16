/// <reference path="./deno.d.ts" />
import { checkAddress, looksLikeBotCheck } from '@/server/net/check';
import { FetchProblem, type FetchResult, type GetOptions, type Net } from '@/server/net/problem';
import { ROBOT_NAME, robotsAllow } from '@/server/net/robots';
import { isPublicAddress } from './addresses';

/** The same rules as src/server/net/net.ts, with what the Edge Runtime offers. One difference remains: `fetch` looks the name up again by itself. */
export interface EdgeNet extends Net {
  /** How long a shop asked us to stay away, when it did. */
  waitSeconds: number | null;
}
export interface EdgeOptions {
  signal?: AbortSignal;
  /** For everything this net does together. The platform ends a function after 150 seconds. */
  budgetMs?: number;
  /** For everything this net reads together. Reading a page costs processor time, of which a function has two seconds. */
  budgetBytes?: number;
  timeoutMs?: number; gapMs?: number;
  resolve?: (host: string) => Promise<string[]>; request?: typeof fetch;
}

const READABLE = /^(text\/(html|plain|markdown|xml)|application\/(json|ld\+json|xhtml\+xml|xml))/i;
const MAX_REDIRECTS = 4;
const MAX_BYTES = 8_000_000;
const AGENT = `${ROBOT_NAME}/1.0 (private single-user tool)`;
/** Kept while the function stays warm, so the next job also leaves the shop alone. */
export const pausedUntil = new Map<string, number>();

/** Every address of a name. A lookup that fails for another reason than "no such record" counts as a failure, because the missing answer could be a private one. */
async function lookUp(host: string): Promise<string[]> {
  const answers = await Promise.allSettled([Deno.resolveDns(host, 'A'), Deno.resolveDns(host, 'AAAA')]);
  const failed = answers.some((a) => a.status === 'rejected' && !/NotFound|no records? found/i.test(`${(a.reason as Error)?.name} ${(a.reason as Error)?.message}`));
  return failed ? [] : answers.flatMap((a) => (a.status === 'fulfilled' ? a.value : []));
}

/** Rules are matched with regular expressions, so a file made to be slow is refused before it is read. */
function rulesOf(text: string): string {
  if (text.split('\n').some((l) => l.length > 2000 || l.split('*').length > 12)) throw new FetchProblem('robots', 'The shop’s rules could not be read, so nothing was.');
  return text;
}

export function createEdgeNet(o: EdgeOptions = {}): EdgeNet {
  const { timeoutMs = 15_000, gapMs = 1000, resolve = lookUp, request = (...a) => fetch(...a) } = o;
  const end = Date.now() + (o.budgetMs ?? 90_000);
  let bytesLeft = o.budgetBytes ?? Infinity;
  const robots = new Map<string, Promise<string>>();
  const nextSlot = new Map<string, number>();

  const stopped = () => new FetchProblem('network', 'The work was stopped.');
  async function waitTurn(host: string): Promise<void> {
    const slot = Math.max(Date.now(), nextSlot.get(host) ?? 0);
    nextSlot.set(host, slot + gapMs);
    if (slot > Date.now()) await new Promise((r) => setTimeout(r, slot - Date.now()));
    if (o.signal?.aborted) throw stopped();
  }

  async function text(r: Response, max: number): Promise<string> {
    const named = /charset\s*=\s*"?([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? 'utf-8';
    let decoder: TextDecoder;
    try {
      decoder = new TextDecoder(named);
    } catch {
      decoder = new TextDecoder();
    }
    const reader = r.body?.getReader();
    let size = 0;
    let out = '';
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      bytesLeft -= value.byteLength;
      if (size > max || bytesLeft < 0) {
        void reader.cancel().catch(() => undefined);
        throw new FetchProblem('too_large', size > max ? 'The page is too large to read safely.' : 'This was too much to read at once. Open the page yourself.');
      }
      out += decoder.decode(value, { stream: true });
    }
    return out + decoder.decode();
  }

  /** One request with no redirect handling. The body of anything but a good answer is dropped. */
  async function ask(url: URL, g: GetOptions): Promise<{ status: number; headers: Headers; text: string }> {
    const left = Math.min(timeoutMs, end - Date.now());
    if (left <= 0) throw new FetchProblem('timeout', 'Reading took too long, so it was stopped.');
    if (o.signal?.aborted) throw stopped();
    const limit = AbortSignal.timeout(left);
    const signal = o.signal ? AbortSignal.any([limit, o.signal]) : limit;
    const problem = (error: unknown) =>
      error instanceof FetchProblem ? error : o.signal?.aborted ? stopped() : limit.aborted ? new FetchProblem('timeout', 'The shop took too long to answer.') : new FetchProblem('network', 'The shop could not be reached.');
    try {
      const addresses = await resolve(url.hostname).catch(() => []);
      if (!addresses.length) throw new FetchProblem('network', 'The address could not be found.');
      if (!addresses.every(isPublicAddress)) throw new FetchProblem('unsafe_url', 'That address leads to a private network, so it was not opened.');
      const r = await request(url.href, {
        redirect: 'manual', signal,
        headers: { 'user-agent': AGENT, accept: 'text/html,application/json,text/markdown,text/plain,*/*;q=0.5', 'accept-language': 'en-US,en;q=0.8', ...g.headers },
      });
      if (r.status !== 200) {
        void r.body?.cancel().catch(() => undefined);
        return { status: r.status, headers: r.headers, text: '' };
      }
      return { status: 200, headers: r.headers, text: await text(r, Math.min(g.maxBytes ?? MAX_BYTES, MAX_BYTES)) };
    } catch (error) {
      throw problem(error);
    }
  }

  const following = (from: URL, to: string): URL => {
    if (!URL.canParse(to, from.href)) throw new FetchProblem('bad_redirect', 'The page tried to move to an address that cannot be read.');
    const next = checkAddress(new URL(to, from).href);
    if (from.protocol === 'https:' && next.protocol !== 'https:') throw new FetchProblem('bad_redirect', 'The page tried to move to an insecure address.');
    return next;
  };

  async function rules(origin: string): Promise<string> {
    let url = new URL('/robots.txt', origin);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const r = await ask(url, { maxBytes: 600_000 });
      const to = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && to) {
        url = following(url, to);
        continue;
      }
      if (r.status === 429 || r.status >= 500) throw new FetchProblem('robots', 'The shop could not say what may be read, so nothing was.');
      return rulesOf(r.text);
    }
    throw new FetchProblem('robots', 'The shop could not say what may be read, so nothing was.');
  }
  async function allowed(url: URL): Promise<boolean> {
    if (!robots.has(url.origin)) robots.set(url.origin, rules(url.origin));
    return robotsAllow(await robots.get(url.origin)!, url.pathname + url.search);
  }

  const net: EdgeNet = {
    waitSeconds: null,
    async get(raw, g = {}): Promise<FetchResult> {
      let url = checkAddress(raw);
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const pause = (pausedUntil.get(url.host) ?? 0) - Date.now();
        if (pause > 0) {
          net.waitSeconds = Math.ceil(pause / 1000);
          throw new FetchProblem('rate_limited', `This shop asked for fewer requests. Try again in ${Math.ceil(pause / 60_000)} min.`);
        }
        if (!g.api && !(await allowed(url))) throw new FetchProblem('robots', 'The shop asks automated tools not to read this page. Open the page yourself and share it.');
        await waitTurn(url.host);
        const r = await ask(url, g);
        const to = r.headers.get('location');
        if (r.status >= 300 && r.status < 400 && to) {
          const next = following(url, to);
          // A key must never travel to a host it was not meant for.
          if (next.host !== url.host && g.headers) throw new FetchProblem('bad_redirect', 'The service redirected somewhere unexpected.');
          url = next;
          continue;
        }
        if (r.status === 429 || r.status === 503) {
          const value = r.headers.get('retry-after') ?? '';
          const asked = /^\d+$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1000;
          net.waitSeconds = Math.ceil(Math.min(asked > 0 ? asked : 600, 86_400));
          pausedUntil.set(url.host, Date.now() + net.waitSeconds * 1000);
          throw new FetchProblem('rate_limited', 'This shop asked for fewer requests. Try again later.');
        }
        if (r.status === 401 || r.status === 403 || r.status === 451) throw new FetchProblem('blocked', 'The shop does not let this tool read the page. Open the page yourself and share it.');
        if (r.status === 404 || r.status === 410) throw new FetchProblem('not_found', 'That page no longer exists.');
        if (r.status !== 200) throw new FetchProblem('bad_status', `The shop answered with an error (${r.status}).`);
        const contentType = r.headers.get('content-type') ?? '';
        if (!(g.types ?? READABLE).test(contentType)) throw new FetchProblem('bad_type', 'That link is not a page this tool can read.');
        if (looksLikeBotCheck(r.text)) throw new FetchProblem('blocked', 'The shop showed a bot check instead of the product. Open the page yourself and share it.');
        return { url: url.href, status: 200, contentType, text: r.text, get bytes() { return new TextEncoder().encode(r.text); }, fetchedAt: new Date().toISOString() };
      }
      throw new FetchProblem('bad_redirect', 'The page kept redirecting.');
    },
  };
  return net;
}
