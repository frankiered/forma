import { describe, expect, test, vi } from 'vitest';
import type { SearchHit } from '@/contract/v1';
import { searchHit } from '@/contract/v1';
import { STORE_MANIFESTS, adapterFor } from '@/retailers';
import type { CapabilityStatus, StoreAdapter, StoreManifest } from '@/retailers/contract';
import { FetchProblem, type Net } from '@/server/net/problem';
import { discover, readCandidates } from '@/server/search/discover';
import { readEntry } from '@/server/search/entry';
import { planSearch } from '@/server/search/plan';
import { braveProvider, tavilyProvider, webSearch, type SearchProvider } from '@/server/search/providers';
import { forStores, type ShoppingQuery } from '@/server/search/query';
import { rankHits, searchHits } from '@/server/search/rank';
import type { SearchJobResult, SearchPort } from '@/server/services/ports';
import * as entry from '@/server/search/entry';
import * as filters from '@/server/search/filters';
import * as planning from '@/server/search/plan';
import * as queries from '@/server/search/query';
import * as ranking from '@/server/search/rank';
import { genericPage } from '../../fixtures/retailers';

const ask = (text: string): ShoppingQuery => {
  const e = readEntry(text);
  if (e.kind !== 'request') throw new Error('expected a request');
  return e.query;
};
const store = (id: string, over: Partial<StoreManifest> & { discovery?: CapabilityStatus } = {}): StoreManifest => {
  const { discovery = 'untested', ...rest } = over;
  const base = STORE_MANIFESTS[0]!;
  return { ...base, id, name: id.toUpperCase(), group: 'core', hosts: [`${id}.example`], home: `https://www.${id}.example`, condition: 'new', retrieval: ['http'], searchUrl: `https://www.${id}.example/search?q={q}`, capabilities: { ...base.capabilities, discovery: { status: discovery, note: '', checkedAt: null } }, ...rest };
};
const adapter = (id: string, found: StoreAdapter['discover'] = async () => [{ url: `https://www.${id}.example/tee`, title: `${id} tee` }]): StoreAdapter => ({
  id, label: id.toUpperCase(), matches: (u) => u.hostname.endsWith(`${id}.example`), canonical: (u) => `https://${u.host}${u.pathname}`, parse: () => { throw new Error('not used'); }, discover: found,
});
/** Stands in for the registry: an adapter by store id. */
const by = (...list: StoreAdapter[]) => (id: string) => list.find((a) => a.id === id);
const net = (pages: Record<string, string | Error>) => {
  const calls: string[] = [];
  const n: Net = {
    get: async (url) => {
      calls.push(url);
      const key = Object.keys(pages).find((k) => url.startsWith(k));
      const page = key ? pages[key]! : new FetchProblem('not_found', 'That page no longer exists.');
      if (page instanceof Error) throw page;
      return { url, status: 200, contentType: 'text/html', text: page, bytes: new Uint8Array(), fetchedAt: '2026-01-02T00:00:00.000Z' };
    },
  };
  return { n, calls };
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('choosing stores', () => {
  const many = Array.from({ length: 30 }, (_, i) => store(`shop${i}`, { discovery: 'verified' }));
  test('a small set, never all of them', () => {
    const plan = planSearch(ask('navy cotton tee'), many, { adapterOf: (id) => adapter(id) });
    expect(plan.ask.length).toBe(20);
    expect(plan.openAtStore.length).toBe(8);
    expect(plan.domains.length).toBeLessThanOrEqual(8);
  });
  test('only stores that allow it, and have code for it, are asked', () => {
    const stores = [store('a', { discovery: 'verified' }), store('b', { discovery: 'blocked' }), store('c', { discovery: 'verified' }), store('d', { discovery: 'partial' }), store('e', { discovery: 'untested' }), store('f', { discovery: 'verified' })];
    const plan = planSearch(ask('navy tee'), stores, { adapterOf: by(adapter('a'), adapter('b'), { ...adapter('c'), discover: undefined }, adapter('d'), adapter('e')) });
    expect(plan.ask).toEqual(['a', 'd']);
  });
  test('a named store is the only one', () => {
    const plan = planSearch({ ...ask('navy tee'), stores: ['b'] }, [store('a', { discovery: 'verified' }), store('b', { discovery: 'blocked' })], { adapterOf: by(adapter('a'), adapter('b')) });
    expect(plan.ask).toEqual([]);
    expect(plan.openAtStore.map((o) => o.store.id)).toEqual(['b']);
    expect(plan.messages.join(' ')).toMatch(/cannot search B/);
  });
  test('a store without a search address is named, not guessed', () => {
    const plan = planSearch({ ...ask('navy tee'), stores: ['b'] }, [store('b', { searchUrl: null })]);
    expect(plan.openAtStore).toEqual([]);
    expect(plan.messages.join(' ')).toBe('Forma cannot search B by itself. Open it yourself and share the product page.');
  });
  test('only tees are looked for, and any other garment says so at once', () => {
    const plan = planSearch(ask('white linen shirt'), [store('a', { discovery: 'verified' })], { adapterOf: by(adapter('a')) });
    expect(plan.ask).toEqual([]);
    expect(plan.openAtStore).toHaveLength(1);
    expect(plan.messages).toEqual(['Forma looks for tees by itself, and for nothing else yet. Use the links to search at the stores, then share the piece you like.']);
  });
  test('a store that is asked is never called impossible to search', () => {
    const picked = ['a', 'b', 'c'].map((id) => store(id, { discovery: id === 'a' ? 'verified' : 'blocked', ...(id === 'b' ? {} : { searchUrl: null }) }));
    const plan = planSearch({ ...ask('navy tee'), stores: ['a', 'b', 'c'] }, picked, { adapterOf: by(adapter('a')) });
    expect(plan.messages).toEqual(['Forma cannot search B and C by itself. Open the search at the store instead. Open C yourself and share the product page.']);
  });
  test('the link carries the shopping words, escaped, and stays at the store', () => {
    const odd = store('a', { searchUrl: 'https://www.a.example/s?q={q}&l={q}' });
    const url = new URL(planSearch(ask('navy cotton tee & more size M for a 96 cm chest'), [odd]).openAtStore[0]!.url);
    expect(url.searchParams.get('q')).toBe(url.searchParams.get('l'));
    expect(url.searchParams.get('q')).toMatch(/navy cotton .*t-shirt/);
    expect(url.href).not.toMatch(/96|chest|size/);
    expect(planSearch(ask('navy tee'), [store('a', { searchUrl: 'https://evil.example/?q={q}' })]).openAtStore).toEqual([]);
  });
  test('the store of the brand comes first, then shops that carry many brands', () => {
    const plan = planSearch({ ...ask('navy tee'), brands: ['B'] }, [store('a'), store('b'), store('c', { group: 'multibrand' })]);
    expect(plan.openAtStore.map((o) => o.store.id)).toEqual(['b', 'c']);
    expect(new URL(plan.openAtStore[0]!.url).searchParams.get('q')).not.toMatch(/\bB\b/);
    expect(new URL(plan.openAtStore[1]!.url).searchParams.get('q')).toMatch(/^B /);
  });
  test('used means shops that sell used', () => {
    const stores = [store('a'), store('b', { condition: 'used', group: 'resale' }), store('c', { condition: 'mixed', group: 'resale' })];
    expect(planSearch(ask('used navy tee'), stores).openAtStore.map((o) => o.store.id).sort()).toEqual(['b', 'c']);
    expect(planSearch(ask('navy tee'), stores).openAtStore.map((o) => o.store.id)).toEqual(['a']);
  });
  test('liked brands come first, and stay here', () => {
    const plan = planSearch(ask('navy tee'), [store('a'), store('b')], { likedBrands: ['B'] });
    expect(plan.openAtStore.map((o) => o.store.id)).toEqual(['b', 'a']);
    expect(JSON.stringify(plan)).not.toMatch(/liked/i);
  });
  test('when nothing can be read automatically it says so', () => expect(planSearch(ask('navy tee'), [store('a')]).messages.join(' ')).toMatch(/No store .* searched automatically/));
  test('a request nobody understands opens nothing', () => expect(planSearch(ask('asdf qwer'), [store('a', { discovery: 'verified' })], { adapterOf: by(adapter('a')) })).toMatchObject({ ask: [], openAtStore: [], domains: [] }));
  test('without a link it does not point at links', () => {
    const bare = planSearch(ask('navy tee'), [{ ...store('z', { discovery: 'blocked' }), searchUrl: null }], { adapterOf: () => undefined });
    expect(bare.messages.join(' ')).toMatch(/paste the address/i);
    expect(bare.messages.join(' ')).not.toMatch(/use the links/i);
  });
  test('the real list gives a valid plan', () => {
    const plan = planSearch(ask('navy cotton tee under $80'), STORE_MANIFESTS);
    expect(plan.ask.length).toBe(18);
    // Their records say that the online reader cannot use their lists.
    expect(plan.ask).not.toContain('abercrombie');
    expect(plan.ask).not.toContain('zegna');
    expect(plan.openAtStore.length).toBeLessThanOrEqual(8);
    for (const o of plan.openAtStore) expect(new URL(o.url).protocol).toBe('https:');
  });
  test('the store’s record decides who may be asked, not the code that exists for it', () => {
    const everyone = STORE_MANIFESTS.filter((m) => planSearch({ ...ask('tee in any condition'), stores: [m.id] }, STORE_MANIFESTS).ask.length);
    expect(everyone.length).toBeGreaterThan(0);
    for (const m of everyone) {
      expect(m.retrieval).toContain('http');
      expect(adapterFor(new URL(m.home)).discover).toBeTypeOf('function');
    }
  });
});

describe('finding links', () => {
  const stores = ['a', 'b'].map((id) => store(id, { discovery: 'verified' }));
  const q = ask('navy tee');
  const { n } = net({});
  test('several sources, each address once', async () => {
    const extra: SearchProvider = { id: 'x', label: 'X search', supports: () => true, search: async () => [{ url: 'https://www.a.example/tee?utm_source=x', title: 'again' }, { url: 'https://other.example/tee', title: 'Other' }] };
    const adapters = [adapter('a'), adapter('b')];
    const r = await discover(q, planSearch(q, stores, { adapterOf: by(...adapters) }), { net: n, adapterOf: by(...adapters), providers: [extra] });
    expect(r.candidates.map((c) => c.url)).toEqual(['https://www.a.example/tee', 'https://www.b.example/tee', 'https://other.example/tee']);
    expect(r).toMatchObject({ partial: false, cancelled: false, messages: [] });
  });
  test('one store that fails does not lose the others', async () => {
    for (const error of [new FetchProblem('timeout', 'The shop took too long to answer.'), new TypeError('secret detail')]) {
      const adapters = [adapter('a', async () => { throw error; }), adapter('b')];
      const r = await discover(q, planSearch(q, stores, { adapterOf: by(...adapters) }), { net: n, adapterOf: by(...adapters) });
      expect(r.candidates).toHaveLength(1);
      expect(r.partial).toBe(true);
      expect(r.messages[0]).toMatch(/^A could not be searched/);
      expect(r.messages.join(' ')).not.toContain('secret detail');
    }
  });
  test('a store can only offer its own pages, and no private address', async () => {
    const adapters = [adapter('a', async () => [{ url: 'https://evil.example/x', title: '' }, { url: 'http://127.0.0.1/admin', title: '' }, { url: 'javascript:alert(1)', title: '' }, { url: 'https://www.a.example/ok', title: 'ok' }])];
    const r = await discover(q, planSearch(q, [stores[0]!], { adapterOf: by(...adapters) }), { net: n, adapterOf: by(...adapters) });
    expect(r.candidates.map((c) => c.url)).toEqual(['https://www.a.example/ok']);
  });
  test('a title keeps no price or stock claim', async () => {
    const adapters = [adapter('a', async () => [{ url: 'https://www.a.example/x', title: 'Navy Tee - $45.00 USD | In Stock, 30% off' }])];
    const r = await discover(q, planSearch(q, [stores[0]!], { adapterOf: by(...adapters) }), { net: n, adapterOf: by(...adapters) });
    expect(r.candidates[0]!.title).toBe('Navy Tee');
  });
  test('a hostile title is cleaned quickly', async () => {
    const at = Date.now();
    const adapters = [adapter('a', async () => ['-'.repeat(190) + 'x', `${'- '.repeat(95)}x`, '$'.repeat(5000), '1'.repeat(5000), '<b>'.repeat(3000)].map((title, i) => ({ url: `https://www.a.example/${i}`, title })))];
    expect((await discover(q, planSearch(q, [stores[0]!], { adapterOf: by(...adapters) }), { net: n, adapterOf: by(...adapters) })).candidates).toHaveLength(5);
    expect(Date.now() - at).toBeLessThan(1500);
  });
  test('stores and services get the shopping words only', async () => {
    const seen: ShoppingQuery[] = [];
    const extra = { body: { chest: 'planted-body' }, wardrobe: ['planted-tee'], notes: 'planted-note', photos: ['planted-photo'] };
    const personal: ShoppingQuery = { ...ask('navy tee size M for a 96 cm chest 77'), ...extra };
    const keep = async (_: Net, query: ShoppingQuery) => { seen.push(query); return []; };
    const provider: SearchProvider = { id: 'x', label: 'X', supports: () => true, search: async (query) => { seen.push(query); return []; } };
    const adapters = [adapter('a', keep)];
    await discover(personal, planSearch(personal, [stores[0]!], { adapterOf: by(...adapters) }), { net: n, adapterOf: by(...adapters), providers: [provider] });
    expect(seen).toHaveLength(2);
    expect(JSON.stringify(seen)).not.toMatch(/96|77|chest|"M"|planted/);
  });
  test('cancelling returns what is there and asks for nothing more', async () => {
    const stop = new AbortController();
    const adapters = [adapter('a'), adapter('b', (m) => { setTimeout(() => stop.abort(), 5); return new Promise((done) => setTimeout(() => done(m.get('https://www.b.example/late').then(() => [])), 60_000)); })];
    const r = await discover(q, planSearch(q, stores, { adapterOf: by(...adapters) }), { net: n, adapterOf: by(...adapters), signal: stop.signal });
    expect(r.cancelled).toBe(true);
    expect(r.candidates.map((c) => c.url)).toEqual(['https://www.a.example/tee']);
    const { n: quiet, calls } = net({});
    await discover(q, planSearch(q, stores, { adapterOf: by(...adapters) }), { net: quiet, adapterOf: by(...adapters), signal: AbortSignal.abort() });
    expect(calls).toEqual([]);
  });
});

describe('reading the pages', () => {
  const q = ask('navy cotton tee under $80');
  test('a link counts only once its own page was read, and the page itself is handed back', async () => {
    const { n } = net({ 'https://shop.example/tee': genericPage('') });
    const r: SearchJobResult = await readCandidates(q, [{ url: 'https://shop.example/tee', title: 'Plain Tee' }, { url: 'https://shop.example/gone', title: 'Gone' }, { url: 'https://www.zara.com/us/en/a-p1.html', title: 'Zara tee' }], { net: n });
    expect(Object.keys(r).sort()).toEqual(['messages', 'products', 'unverified']);
    expect(r.products).toHaveLength(1);
    expect(r.products[0]).toMatchObject({ title: 'Plain Tee', url: 'https://shop.example/tee', fetchedAt: expect.any(String) });
    expect(r.products[0]!.variants[0]).toMatchObject({ price: 39.5, currency: 'USD' });
    expect(r.unverified.map((u) => u.url).sort()).toEqual(['https://shop.example/gone', 'https://www.zara.com/us/en/a-p1.html']);
    for (const u of r.unverified) expect(Object.keys(u).sort()).toEqual(['reason', 'title', 'url']);
  });
  test('what comes back holds no hit, verdict or size that was asked for', async () => {
    const { n } = net({ 'https://shop.example/tee': genericPage('') });
    const r = await readCandidates(forStores(ask('navy tee size XXL for a 96 cm chest')), [{ url: 'https://shop.example/tee', title: '' }], { net: n });
    expect(r.products).toHaveLength(1);
    expect(JSON.stringify(r)).not.toMatch(/verdict|closestSize|2XL|96 cm/);
  });
  test('a store that only shows pages to people is never requested', async () => {
    const { n, calls } = net({});
    const closed = STORE_MANIFESTS.find((m) => !m.retrieval.includes('http'))!;
    const r = await readCandidates(q, [{ url: `${closed.home}/a`, title: 'A' }], { net: n });
    expect(calls).toEqual([]);
    expect(r.unverified[0]!.reason).toMatch(/browser/i);
  });
  test('no more than eight pages, and it says so', async () => {
    const { n, calls } = net({});
    const r = await readCandidates(q, Array.from({ length: 12 }, (_, i) => ({ url: `https://shop.example/${i}`, title: '' })), { net: n });
    expect(calls).toHaveLength(8);
    expect(r.messages.join(' ')).toMatch(/4 links were left/);
  });
  test('cancelling stops the reading', async () => {
    const { n, calls } = net({});
    const r = await readCandidates(q, [{ url: 'https://shop.example/1', title: '' }], { net: n, signal: AbortSignal.abort() });
    expect(calls).toEqual([]);
    expect(r).toMatchObject({ products: [], messages: ['The search was stopped.'] });
  });
});

describe('hits, made where the wardrobe is', () => {
  const read = async (words = 'navy cotton tee under $80') => (await readCandidates(ask(words), [{ url: 'https://shop.example/tee', title: '' }], { net: net({ 'https://shop.example/tee': genericPage('') }).n })).products[0]!;
  test('pages with their verdicts become ranked hits', async () => {
    const page = await read();
    const second = { ...page, url: 'https://shop.example/second', title: 'Second' };
    const { hits, messages } = searchHits([{ product: page, verdict: 'try_first', closestSize: 'M' }, { product: second, verdict: 'strong', closestSize: 'L', productId: '6f0f5a4c-5d8e-4b53-9d0a-0d8f0e1a2b3c' }], ask('navy cotton tee under $80'));
    expect(hits.map((h) => h.title)).toEqual(['Second', 'Plain Tee']);
    expect(hits[0]).toMatchObject({ verdict: 'strong', closestSize: 'L', productId: '6f0f5a4c-5d8e-4b53-9d0a-0d8f0e1a2b3c', match: 'confirmed', priceFrom: 39.5, currency: 'USD' });
    for (const h of hits) expect(searchHit.parse(h)).toEqual(h);
    expect(messages).toEqual([]);
  });
  test('the full request is checked here, with the size and the condition', async () => {
    const page = await read('navy tee');
    const sized = { ...page, variants: [{ ...page.variants[0]!, size: 'M', length: 'Short' }] };
    const { hits, messages } = searchHits([{ product: sized, verdict: null, closestSize: null }, { product: { ...sized, url: 'https://shop.example/used', condition: 'used' as const }, verdict: null, closestSize: null }], ask('navy tee size M'));
    expect(hits).toEqual([]);
    expect(messages).toEqual(['2 pages were read and did not match your filters.']);
  });
  test('the backend’s port is met', () => {
    const port: SearchPort = { ...entry, ...filters, ...planning, ...queries, ...ranking };
    expect(port.planSearch(ask('navy tee'), STORE_MANIFESTS, { likedBrands: [] }).messages).toBeInstanceOf(Array);
  });
});

describe('order', () => {
  const hit = (title: string, over: Partial<SearchHit> = {}): SearchHit => ({ productId: null, url: `https://shop.example/${title}`, title, brand: '', store: null, imageUrl: null, composition: '', hemType: 'unknown', condition: 'new', priceFrom: 50, currency: 'USD', colours: [], sizesInStock: ['M'], availability: 'in_stock', checkedAt: '2026-01-02T00:00:00.000Z', match: 'confirmed', notConfirmed: [], verdict: null, closestSize: null, ...over });
  test('match, then fit, then liked brands', () => {
    const hits = [
      hit('liked', { brand: 'Sunspel' }), hit('possible2', { match: 'possible', notConfirmed: ['price', 'hem'], verdict: 'strong' }), hit('skip', { verdict: 'skip', brand: 'Sunspel' }), hit('strong', { verdict: 'strong' }), hit('try', { verdict: 'try_first' }),
      hit('possible1', { match: 'possible', notConfirmed: ['hem'] }), hit('plain'),
    ];
    expect(rankHits(hits, { likedBrands: ['sunspel'] }).map((h) => h.title)).toEqual(['strong', 'try', 'liked', 'plain', 'skip', 'possible1', 'possible2']);
    expect(hits[0]!.title).toBe('liked');
  });
  test('a hit nobody read cannot claim a price or stock', () => {
    expect(rankHits([hit('snippet', { checkedAt: null })])[0]).toMatchObject({ priceFrom: null, availability: 'unknown', sizesInStock: [], match: 'possible', notConfirmed: ['price', 'stock'] });
    expect(rankHits([hit('saved', { checkedAt: null, productId: '6f0f5a4c-5d8e-4b53-9d0a-0d8f0e1a2b3c' })])[0]).toMatchObject({ priceFrom: 50 });
  });
  test('the same page once', () => expect(rankHits([hit('a'), hit('a', { match: 'possible' })])).toHaveLength(1));
});

describe('search services', () => {
  const usage = { key: { usage: 10, limit: null }, account: { current_plan: 'Researcher', plan_usage: 10, plan_limit: 1000, paygo_usage: 0, paygo_limit: null } };
  const found = { results: [{ url: 'https://shop.example/tee', title: 'Tee $20', content: 'only $20, in stock', score: 0.9 }] };
  test('off without a key, with no request', async () => {
    const request = vi.fn<typeof fetch>();
    expect(await webSearch({}, request)).toMatchObject({ providers: [], message: expect.stringMatching(/off/) });
    expect(request).not.toHaveBeenCalled();
  });
  test('Tavily gets shopping words and the chosen hosts, and returns links only', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(reply(usage)).mockResolvedValueOnce(reply(found));
    const { providers } = await webSearch({ tavilyKey: 'tvly-stand-in' }, request);
    const q = ask('navy cotton tee size M under $80 for my 96 cm chest');
    const links = await providers[0]!.search(q, net({}).n, { domains: ['shop.example'] });
    expect(links).toEqual([{ url: 'https://shop.example/tee', title: 'Tee $20' }]);
    const [url, init] = request.mock.calls[1]!;
    expect(String(url)).toBe('https://api.tavily.com/search');
    expect(new Headers(init!.headers).get('authorization')).toBe('Bearer tvly-stand-in');
    const body = JSON.parse(String(init!.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ search_depth: 'basic', include_domains: ['shop.example'], include_answer: false, include_raw_content: false, auto_parameters: false });
    expect(String(init!.body)).not.toMatch(/96|chest|size/);
  });
  test('it stays inside the included credits', async () => {
    for (const account of [{ ...usage.account, plan_usage: 1000 }, { ...usage.account, plan_limit: null }, {}]) {
      const request = vi.fn<typeof fetch>().mockResolvedValue(reply({ account }));
      const r = await webSearch({ tavilyKey: 'k' }, request);
      expect(r.providers).toEqual([]);
      expect(r.message).toBeTruthy();
      expect(request).toHaveBeenCalledTimes(1);
    }
  });
  test.each([[401, /key/i], [429, /fewer|later/i], [432, /free searches/i], [433, /free searches/i], [500, /error/i]])('answer %i in plain words, without the key', async (status, words) => {
    const search = tavilyProvider('tvly-stand-in', async () => reply({ detail: { error: 'tvly-stand-in' } }, status)).search(ask('tee'), net({}).n);
    const error = await search.catch((e: unknown) => e as Error);
    expect(error).toBeInstanceOf(FetchProblem);
    expect((error as Error).message).toMatch(words);
    expect((error as Error).message).not.toContain('tvly');
  });
  test('an unreadable answer is a failure, not a crash', async () => {
    for (const body of ['<html>', '{"results":7}', 'null']) await expect(tavilyProvider('k', async () => new Response(body)).search(ask('tee'), net({}).n)).rejects.toBeInstanceOf(FetchProblem);
  });
  test('Brave needs a card, so it is never offered', async () => {
    expect(braveProvider('k').needsCard).toBe(true);
    const r = await webSearch({ tavilyKey: 'k' }, async () => reply(usage));
    expect(r.providers.map((p) => p.id)).toEqual(['tavily']);
  });
});
