import { z } from 'zod';
import { colourways } from '@/retailers/stores/buckmason/adapter';
import { plain } from '../import/facts';
import { FetchProblem, type Net } from '../net/problem';
import { colourMatches, providerText, type ShoppingQuery } from './query';

export interface Candidate { url: string; title: string }
/** A source of product links. It is given a shopping request and nothing else. */
export interface SearchProvider {
  id: string;
  label: string;
  supports(q: ShoppingQuery): boolean;
  search(q: ShoppingQuery, net: Net): Promise<Candidate[]>;
}

const braveResponse = z.object({ web: z.object({ results: z.array(z.object({ url: z.string(), title: z.string() })) }).optional() });

/** Brave Search API. Links only: every page is read separately before it counts as a result. */
export const braveProvider = (key: string, base = process.env.BRAVE_SEARCH_API_BASE || 'https://api.search.brave.com'): SearchProvider => ({
  id: 'brave', label: 'Brave Search', supports: () => true,
  async search(q, net) {
    const params = new URLSearchParams({ q: providerText(q), count: '12', country: 'us', search_lang: 'en', safesearch: 'strict' });
    const r = await net.get(`${base}/res/v1/web/search?${params}`, { api: true, headers: { 'X-Subscription-Token': key, accept: 'application/json' }, types: /json|html/i });
    let body: unknown;
    try {
      body = JSON.parse(r.text);
    } catch {
      throw new FetchProblem('bad_type', 'Brave Search sent an unreadable answer.');
    }
    const parsed = braveResponse.safeParse(body);
    if (!parsed.success) throw new FetchProblem('bad_type', 'Brave Search sent an unexpected answer.');
    return (parsed.data.web?.results ?? []).map((x) => ({ url: x.url, title: plain(x.title) }));
  },
});

/** The open catalog Buck Mason publishes for tools. Needs no key. Men's tees only. */
export const buckMasonCatalogue: SearchProvider = {
  id: 'buckmason', label: 'Buck Mason catalog',
  supports: (q) => q.category === 'tshirt' && (!q.brands.length || q.brands.includes('Buck Mason')),
  async search(q, net) {
    const listing = await net.get('https://www.buckmason.com/mens/tops/tees.md');
    const lines = [...listing.text.matchAll(/^- \[([^\]]+)\]\((https:\/\/www\.buckmason\.com\/products\/[\w-]+)\) — (.*)$/gm)].map((m) => ({ name: plain(m[1]), url: m[2]!, about: plain(m[3], 400) }));
    const trim = q.fitWords.some((f) => /fitted|slim|athletic|tailored|muscle/.test(f));
    const wanted = lines
      .filter((l) => !(q.hem === 'straight' && /curved hem/i.test(l.name)) && !(q.hem === 'curved' && !/curved/i.test(l.name)) && !(trim && /boxy|relaxed|oversized/i.test(`${l.name} ${l.about}`)))
      .map((l, i) => ({ ...l, i, score: [...q.terms, ...q.composition].filter((t) => `${l.name} ${l.about}`.toLowerCase().includes(t.toLowerCase())).length }))
      .sort((a, b) => b.score - a.score || a.i - b.i).slice(0, 9);

    const out: Candidate[] = [];
    for (const line of wanted) {
      try {
        const colours = colourways((await net.get(`${line.url}.md`)).text).filter((c) => c.available);
        const pick = q.colours.length ? colours.filter((c) => q.colours.some((w) => colourMatches(w, c.name))) : colours.slice(0, 1);
        out.push(...pick.slice(0, 2).map((c) => ({ url: c.url, title: c.name })));
      } catch (error) {
        if (!(error instanceof FetchProblem) || error.code === 'rate_limited') throw error;
      }
    }
    return out.slice(0, 6);
  },
};
