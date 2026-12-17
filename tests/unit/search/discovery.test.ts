import { describe, expect, test, vi } from 'vitest';
import type { SearchHit } from '@/contract/v1';
import { searchHit } from '@/contract/v1';
import { STORE_MANIFESTS, adapterFor } from '@/retailers';
import type { StoreManifest } from '@/retailers/contract';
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
const store = (id: string, over: Partial<StoreManifest> = {}): StoreManifest => {
  const base = STORE_MANIFESTS[0]!;
  return { ...base, id, name: id.toUpperCase(), group: 'core', hosts: [`${id}.example`], home: `https://www.${id}.example`, condition: 'new', retrieval: ['http'], searchUrl: `https://www.${id}.example/search?q={q}`, ...over };
};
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
  /** Says which stores have a list of the garment. */
  const having = (...ids: string[]) => ({ lists: (m: StoreManifest) => ids.includes(m.id) });
  test('every store with a list of the garment counts, and the links stay few', () => {
    const many = Array.from({ length: 30 }, (_, i) => store(`shop${i}`));
    const plan = planSearch(ask('navy cotton tee'), many, { lists: () => true });
    expect(plan.ask).toHaveLength(30);
    expect(plan.openAtStore.length).toBe(8);
    expect(plan.domains.length).toBeLessThanOrEqual(8);
  });
  test('the garment decides', () => {
    const lists = (m: StoreManifest, garment: string) => (m.id === 'a' ? garment === 'tshirt' : true);
    expect(planSearch(ask('navy tee'), [store('a'), store('b')], { lists }).ask).toEqual(['a', 'b']);
    expect(planSearch(ask('black pants'), [store('a'), store('b')], { lists }).ask).toEqual(['b']);
  });
  test('a named store is the only one', () => {
    const plan = planSearch({ ...ask('navy tee'), stores: ['b'] }, [store('a'), store('b')], having('a'));
    expect(plan.ask).toEqual([]);
    expect(plan.openAtStore.map((o) => o.store.id)).toEqual(['b']);
    expect(plan.messages.join(' ')).toMatch(/cannot search B/);
  });
  test('a store without a search address is named, not guessed', () => {
    const plan = planSearch({ ...ask('navy tee'), stores: ['b'] }, [store('b', { searchUrl: null })], having());
    expect(plan.openAtStore).toEqual([]);
    expect(plan.messages.join(' ')).toBe('Forma cannot search B by itself. Open it yourself and share the product page.');
  });
  test('a store that can be searched is never called impossible to search', () => {
    const picked = ['a', 'b', 'c'].map((id) => store(id, id === 'b' ? {} : { searchUrl: null }));
    const plan = planSearch({ ...ask('navy tee'), stores: ['a', 'b', 'c'] }, picked, having('a'));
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
  test('used means shops that sell used, and without a word about it both kinds count', () => {
    const stores = [store('a'), store('b', { condition: 'used', group: 'resale' }), store('c', { condition: 'mixed', group: 'resale' })];
    expect(planSearch(ask('used navy tee'), stores).openAtStore.map((o) => o.store.id).sort()).toEqual(['b', 'c']);
    expect(planSearch(ask('navy tee'), stores).openAtStore.map((o) => o.store.id).sort()).toEqual(['a', 'b', 'c']);
    expect(planSearch(ask('brand new navy tee'), stores).openAtStore.map((o) => o.store.id)).toEqual(['a']);
    // Its list says of each piece whether it is new, so it can be asked. Its search page cannot.
    expect(planSearch(ask('brand new navy tee'), stores, { lists: (m) => m.id === 'c' }).ask).toEqual(['c']);
  });
  test('liked brands come first, and stay here', () => {
    const plan = planSearch(ask('navy tee'), [store('a'), store('b')], { likedBrands: ['B'] });
    expect(plan.openAtStore.map((o) => o.store.id)).toEqual(['b', 'a']);
    expect(JSON.stringify(plan)).not.toMatch(/liked/i);
  });
  test('when nothing can be read automatically it says so', () => expect(planSearch(ask('navy tee'), [store('a')], having()).messages.join(' ')).toMatch(/No store .* searched automatically/));
  test('a request nobody understands opens nothing', () => expect(planSearch(ask('asdf qwer'), [store('a')], having('a'))).toMatchObject({ ask: [], openAtStore: [], domains: [] }));
  test('without a link it does not point at links', () => {
    const bare = planSearch(ask('navy tee'), [store('z', { searchUrl: null })], having());
    expect(bare.messages.join(' ')).toMatch(/paste the address/i);
    expect(bare.messages.join(' ')).not.toMatch(/use the links/i);
  });
  test('the real list gives a valid plan', () => {
    const plan = planSearch(ask('navy cotton tee under $80'), STORE_MANIFESTS);
    // The shop refuses the online reader, so its list is never used.
    expect(plan.ask).not.toContain('abercrombie');
    expect(plan.ask).toContain('jamesperse');
    expect(plan.openAtStore.length).toBeLessThanOrEqual(8);
    for (const o of plan.openAtStore) expect(new URL(o.url).protocol).toBe('https:');
  });
  test('the store’s record decides who may be asked, not the code that exists for it', () => {
    const everyone = STORE_MANIFESTS.filter((m) => planSearch({ ...ask('tee in any condition'), stores: [m.id] }, STORE_MANIFESTS).ask.length);
    expect(everyone.length).toBeGreaterThan(0);
    for (const m of everyone) {
      const { lists, windowLists } = adapterFor(new URL(m.home));
      if (m.retrieval.includes('http')) expect(lists?.categories, m.id).toContain('tshirt');
      else expect(m.retrieval.includes('browser') && windowLists?.sections.tshirt?.length, m.id).toBeGreaterThan(0);
    }
  });
});

describe('finding links with a search service', () => {
  const q = ask('navy tee');
  const { n } = net({});
  const service = (id: string, search: SearchProvider['search'] = async () => [{ url: `https://www.${id}.example/tee`, title: `${id} tee` }]): SearchProvider => ({ id, label: id.toUpperCase(), supports: () => true, search });
  const find = (providers: SearchProvider[], o: { net?: Net; signal?: AbortSignal } = {}) => discover(q, [], { net: n, providers, ...o });
  test('several sources, each address once', async () => {
    const r = await find([service('a'), service('b'), service('x', async () => [{ url: 'https://www.a.example/tee?utm_source=x', title: 'again' }, { url: 'https://other.example/tee', title: 'Other' }])]);
    expect(r.candidates.map((c) => c.url)).toEqual(['https://www.a.example/tee', 'https://www.b.example/tee', 'https://other.example/tee']);
    expect(r).toMatchObject({ partial: false, cancelled: false, messages: [] });
  });
  test('one that fails does not lose the others', async () => {
    for (const error of [new FetchProblem('timeout', 'The shop took too long to answer.'), new TypeError('secret detail')]) {
      const r = await find([service('a', async () => { throw error; }), service('b')]);
      expect(r.candidates).toHaveLength(1);
      expect(r.partial).toBe(true);
      expect(r.messages[0]).toMatch(/^A could not be searched/);
      expect(r.messages.join(' ')).not.toContain('secret detail');
    }
  });
  test('no private address is offered', async () => {
    const r = await find([service('a', async () => [{ url: 'http://127.0.0.1/admin', title: '' }, { url: 'javascript:alert(1)', title: '' }, { url: 'https://www.a.example/ok', title: 'ok' }])]);
    expect(r.candidates.map((c) => c.url)).toEqual(['https://www.a.example/ok']);
  });
  test('a title keeps no price or stock claim', async () => {
    expect((await find([service('a', async () => [{ url: 'https://www.a.example/x', title: 'Navy Tee - $45.00 USD | In Stock, 30% off' }])])).candidates[0]!.title).toBe('Navy Tee');
  });
  test('a hostile title is cleaned quickly', async () => {
    const at = Date.now();
    const titles = ['-'.repeat(190) + 'x', `${'- '.repeat(95)}x`, '$'.repeat(5000), '1'.repeat(5000), '<b>'.repeat(3000)];
    expect((await find([service('a', async () => titles.map((title, i) => ({ url: `https://www.a.example/${i}`, title })))])).candidates).toHaveLength(5);
    expect(Date.now() - at).toBeLessThan(1500);
  });
  test('services get the shopping words only', async () => {
    const seen: ShoppingQuery[] = [];
    const extra = { body: { chest: 'planted-body' }, wardrobe: ['planted-tee'], notes: 'planted-note', photos: ['planted-photo'] };
    await discover({ ...ask('navy tee size M for a 96 cm chest 77'), ...extra }, [], { net: n, providers: [service('x', async (query) => { seen.push(query); return []; })] });
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toMatch(/96|77|chest|"M"|planted/);
  });
  test('cancelling returns what is there and asks for nothing more', async () => {
    const stop = new AbortController();
    const slow = service('b', (_, m) => { setTimeout(() => stop.abort(), 5); return new Promise((done) => setTimeout(() => done(m.get('https://www.b.example/late').then(() => [])), 60_000)); });
    const r = await find([service('a'), slow], { signal: stop.signal });
    expect(r.cancelled).toBe(true);
    expect(r.candidates.map((c) => c.url)).toEqual(['https://www.a.example/tee']);
    const { n: quiet, calls } = net({});
    await find([service('a'), slow], { net: quiet, signal: AbortSignal.abort() });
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
  const hit = (title: string, over: Partial<SearchHit> = {}): SearchHit => ({ productId: null, url: `https://shop.example/${title}`, title, brand: '', store: null, imageUrl: null, composition: '', hemType: 'unknown', condition: 'new', priceFrom: 50, currency: 'USD', colours: [], sizesInStock: ['M'], availability: 'in_stock', checkedAt: '2026-01-02T00:00:00.000Z', match: 'confirmed', notConfirmed: [], verdict: null, closestSize: null, fit: null, ...over });
  test('an estimate counts in steps: likely, may, nothing known, long shot', () => {
    const fit = (likelihood: number) => ({ verdict: 'try_first' as const, fit: { size: 'M', likelihood, basis: 'size_chart' as const, text: '', rests: '', why: '', soldOut: false } });
    const hits = [hit('shot', fit(0.3)), hit('unknown'), hit('may', fit(0.5)), hit('no', { ...fit(0.1), verdict: 'skip' }), hit('likely', fit(0.65)), hit('likelier', fit(0.9)), hit('strong', { ...fit(0.8), verdict: 'strong' })];
    // Between two likely ones the stores' own order stays, because a few percent in an estimate mean nothing.
    expect(rankHits(hits).map((h) => h.title)).toEqual(['strong', 'likely', 'likelier', 'may', 'unknown', 'shot', 'no']);
  });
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
