import { lookup } from 'node:dns/promises';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { isPublicAddress } from './addresses';
import { FetchProblem, type FetchResult, type GetOptions, type Net } from './problem';
import { checkAddress, looksLikeBotCheck } from './check';
import { ROBOT_NAME, robotsAllow } from './robots';

export { checkAddress, looksLikeBotCheck } from './check';
export { FetchProblem, type FetchResult, type GetOptions, type Net, type ProblemCode } from './problem';

export interface NetOptions {
  offline?: boolean;
  /** Exact host:port pairs that skip the public address rule. For tests only. */
  allowHosts?: string[];
  gapMs?: number; timeoutMs?: number; respectRobots?: boolean;
  resolve?: (host: string) => Promise<string[]>;
}

const READABLE = /^(text\/(html|plain|markdown|xml)|application\/(json|ld\+json|xhtml\+xml|xml))/i;
const MAX_REDIRECTS = 4;
const CACHE_MS = 10 * 60_000;

export function createNet(options: NetOptions = {}): Net {
  const { offline = false, allowHosts = [], gapMs = 1000, timeoutMs = 15_000, respectRobots = true } = options;
  const resolve = options.resolve ?? (async (host: string) => (await lookup(host, { all: true, verbatim: false })).map((a) => a.address));
  const robots = new Map<string, Promise<string>>();
  const nextSlot = new Map<string, number>();
  const pausedUntil = new Map<string, number>();
  const cache = new Map<string, { at: number; result: FetchResult }>();

  async function waitTurn(host: string): Promise<void> {
    const slot = Math.max(Date.now(), nextSlot.get(host) ?? 0);
    nextSlot.set(host, slot + gapMs);
    const wait = slot - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }

  /** One request with no redirect handling. The connection goes to the address that was checked. */
  async function request(url: URL, o: GetOptions, deadline: number): Promise<{ status: number; headers: IncomingMessage['headers']; body: Buffer }> {
    const trusted = allowHosts.includes(url.host);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    let pinned: string | null = null;
    if (!isIP(host)) {
      const addresses = await resolve(host).catch(() => {
        throw new FetchProblem('network', 'The address could not be found. Check the link and your connection.');
      });
      if (!addresses.length) throw new FetchProblem('network', 'The address could not be found.');
      if (!trusted && !addresses.every(isPublicAddress)) throw new FetchProblem('unsafe_url', 'That address leads to a private network, so it was not opened.');
      pinned = addresses.find((a) => isIP(a) === 4) ?? addresses[0]!;
    }
    const pin: LookupFunction = (_host, opts, callback) => {
      const family = isIP(pinned!);
      if (opts.all) (callback as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: pinned!, family }]);
      else callback(null, pinned!, family);
    };
    const maxBytes = o.maxBytes ?? 5_000_000;
    return new Promise((done, fail) => {
      const left = deadline - Date.now();
      const stop = (problem: FetchProblem) => {
        clearTimeout(timer);
        req.destroy();
        fail(problem);
      };
      const timer = setTimeout(() => stop(new FetchProblem('timeout', 'The shop took too long to answer.')), Math.max(1, left));
      const req = (url.protocol === 'https:' ? https : http).request(
        url,
        {
          ...(pinned ? { lookup: pin } : {}), agent: false,
          headers: { 'user-agent': `${ROBOT_NAME}/1.0 (local single-user tool)`, accept: 'text/html,application/json,text/markdown,text/plain,*/*;q=0.5', 'accept-language': 'en-US,en;q=0.8', 'accept-encoding': 'gzip, deflate, br', ...o.headers },
        },
        (res) => {
          const encoding = res.headers['content-encoding'];
          const unzip = encoding === 'gzip' ? createGunzip() : encoding === 'br' ? createBrotliDecompress() : encoding === 'deflate' ? createInflate() : null;
          const stream: Readable = unzip ? res.pipe(unzip) : res;
          const chunks: Buffer[] = [];
          let size = 0;
          stream.on('data', (c: Buffer) => {
            size += c.length;
            if (size > maxBytes) stop(new FetchProblem('too_large', 'The page is too large to read safely.'));
            else chunks.push(c);
          });
          stream.on('end', () => {
            clearTimeout(timer);
            done({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
          });
          const broken = () => stop(new FetchProblem('network', 'The connection broke while reading the page.'));
          stream.on('error', broken);
          res.on('error', broken);
        },
      );
      req.on('error', () => stop(new FetchProblem('network', 'The shop could not be reached. Check your connection.')));
      req.end();
    });
  }

  async function allowedByRobots(url: URL, deadline: number): Promise<boolean> {
    if (!robots.has(url.origin)) {
      robots.set(url.origin, request(new URL('/robots.txt', url), { maxBytes: 600_000 }, deadline).then((r) => {
        if (r.status >= 500) throw new FetchProblem('robots', 'The shop could not say what may be read, so nothing was.');
        return r.status === 200 ? r.body.toString('utf8') : '';
      }));
    }
    try {
      return robotsAllow(await robots.get(url.origin)!, url.pathname + url.search);
    } catch (error) {
      robots.delete(url.origin);
      throw error;
    }
  }

  async function get(raw: string, o: GetOptions = {}): Promise<FetchResult> {
    let url = checkAddress(raw, allowHosts);
    if (offline) throw new FetchProblem('offline', 'Offline mode is on, so nothing was requested.');
    const key = url.href;
    const hit = cache.get(key);
    if (hit && !o.fresh && !o.api && Date.now() - hit.at < CACHE_MS) return hit.result;
    const types = o.types ?? READABLE;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const pause = pausedUntil.get(url.host) ?? 0;
      if (pause > Date.now()) throw new FetchProblem('rate_limited', `This shop asked for fewer requests. Try again in ${Math.ceil((pause - Date.now()) / 60_000)} min.`);
      if (respectRobots && !o.api && !(await allowedByRobots(url, Date.now() + timeoutMs))) throw new FetchProblem('robots', 'The shop asks automated tools not to read this page. Paste the details instead.');
      await waitTurn(url.host);
      const r = await request(url, o, Date.now() + timeoutMs);

      if (r.status >= 300 && r.status < 400 && r.headers.location) {
        const next = checkAddress(new URL(r.headers.location, url).href, allowHosts);
        if (url.protocol === 'https:' && next.protocol !== 'https:') throw new FetchProblem('bad_redirect', 'The page tried to move to an insecure address.');
        // A key must never travel to a host it was not meant for.
        if (next.host !== url.host && o.headers) throw new FetchProblem('bad_redirect', 'The service redirected somewhere unexpected.');
        url = next;
        continue;
      }
      if (r.status === 429 || r.status === 503) {
        const seconds = Number(r.headers['retry-after']);
        pausedUntil.set(url.host, Date.now() + Math.min(Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 600_000, 3_600_000));
        throw new FetchProblem('rate_limited', 'This shop asked for fewer requests. Try again later.');
      }
      if (r.status === 401 || r.status === 403) throw new FetchProblem('blocked', 'The shop does not let this tool read the page. Paste the details instead.');
      if (r.status === 404 || r.status === 410) throw new FetchProblem('not_found', 'That page no longer exists.');
      if (r.status !== 200) throw new FetchProblem('bad_status', `The shop answered with an error (${r.status}).`);
      const contentType = String(r.headers['content-type'] ?? '');
      if (!types.test(contentType)) throw new FetchProblem('bad_type', 'That link is not a page this tool can read.');
      const text = READABLE.test(contentType) ? r.body.toString('utf8') : '';
      if (looksLikeBotCheck(text)) throw new FetchProblem('blocked', 'The shop showed a bot check instead of the product. Open it in a browser window or paste the details.');
      const result: FetchResult = { url: url.href, status: r.status, contentType, text, bytes: new Uint8Array(r.body), fetchedAt: new Date().toISOString() };
      if (!o.api) {
        if (cache.size > 60) cache.delete(cache.keys().next().value!);
        cache.set(key, { at: Date.now(), result });
      }
      return result;
    }
    throw new FetchProblem('bad_redirect', 'The page kept redirecting.');
  }
  return { get };
}

const holder = globalThis as unknown as { __fitNet?: Map<string, Net> };
export const testHosts = (): string[] => (process.env.FIT_TEST_ALLOW_HOSTS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** The app's shared network client, so spacing and pauses hold across requests. */
export function appNet(offline: boolean): Net {
  holder.__fitNet ??= new Map();
  const key = String(offline);
  if (!holder.__fitNet.has(key)) holder.__fitNet.set(key, createNet({ offline, allowHosts: testHosts(), gapMs: testHosts().length ? 0 : 1000 }));
  return holder.__fitNet.get(key)!;
}
