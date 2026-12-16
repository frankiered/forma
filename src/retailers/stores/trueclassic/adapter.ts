import * as cheerio from 'cheerio';
import type { Candidate, StoreAdapter } from '@/retailers/contract';
import { shopifyStore } from '@/retailers/shopify';
import { titleCase } from '@/server/import/facts';

const home = 'https://www.trueclassictees.com';
const base = shopifyStore({ id: 'trueclassic', label: 'True Classic', host: 'trueclassictees.com', brand: 'True Classic', charts: () => [] });
const handleOf = (url: URL) => /\/products\/([^/?#]+)/.exec(url.pathname)?.[1];

const fieldOf = (file: string, key: 'type'): string => {
  try { return String((JSON.parse(file) as Record<string, unknown>)[key] ?? ''); } catch { return ''; }
};

const trueClassic: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const file = sources.find((s) => s.kind === 'data')?.text ?? '';
    const raw = base.parse(sources, url, fetchedAt);
    // The shop files its tees as "Short Sleeve Crew", which the generic reader does not know.
    const typed = /^short sleeve (crew|v-neck)/i.test(fieldOf(file, 'type'));
    const p = typed ? { ...raw, category: 'tshirt' as const, notes: raw.notes.filter((n) => !/not clear/.test(n)) } : raw;
    const notes = [...p.notes];
    if (/\b\d+[- ]?pack\b/i.test(p.title)) notes.push('This is a multi-pack, not a single tee. The price is for the whole pack as listed.');
    // The size tiles recommend a size from body weight and height. They hold no chest or garment number.
    if (/size-chart-modal-tiles/.test(sources.find((s) => s.kind === 'page')?.text ?? '')) notes.push('The shop\'s size guide recommends a size from body weight and height, with no chest or garment measurements, so no chart was used.');
    return { ...p, notes };
  },
  async discover(net, query) {
    const words = [...new Set([...query.colours, ...query.terms, 'tee'])].join(' ');
    const $ = cheerio.load((await net.get(`${home}/search?q=${encodeURIComponent(words)}`)).text);
    const found = new Map<string, Candidate>();
    $('a[href]').each((_, a) => {
      let link: URL;
      try { link = new URL($(a).attr('href') ?? '', home); } catch { return; }
      const handle = handleOf(link);
      if (link.host !== 'www.trueclassictees.com' || !handle || /^gift-card/.test(handle)) return;
      const url = `${home}/products/${handle}`;
      if (!found.has(url)) found.set(url, { url, title: titleCase(handle.replace(/-/g, ' ')) });
    });
    return [...found.values()].slice(0, 12);
  },
};
export default trueClassic;
