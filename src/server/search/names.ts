import type { StoreManifest } from '@/retailers/contract';

export interface StoreName {
  /** Null for a brand without a store here. */
  id: string | null;
  brand: string;
  /** Sells many brands, so its name is never a brand. */
  many: boolean;
  condition: StoreManifest['condition'];
  spelled: RegExp;
  /** An everyday word. It counts only as written here, or right after "at" or "from". */
  exact?: RegExp;
}
export interface FoundNames { text: string; stores: StoreName[]; brands: string[] }

/** What people type, beyond the store's own name and address. */
const ALIASES: Record<string, string[]> = {
  abercrombie: ['abercrombie'], apc: ['a.p.c'], bloomingdales: ['bloomies', 'bloomingdale'], boggi: ['boggi'], endclothing: ['end'], lululemon: ['lulu'], mango: ['mango'], massimodutti: ['massimo'], neimanmarcus: ['neiman', 'neimans'],
  ragandbone: ['rag bone'], ralphlauren: ['polo ralph lauren'], saks: ['saks'], theoutnet: ['outnet'], therealreal: ['real real', 'trr'], vestiaire: ['vestiaire'], toddsnyder: ['tod snyder'],
};
const BRAND: Record<string, string> = { abercrombie: 'Abercrombie', boggi: 'Boggi', lululemon: 'Lululemon', mango: 'Mango' };
const EVERYDAY: Record<string, RegExp> = { cuts: /^Cuts$/, endclothing: /^END\.?$|[Cc][Ll]othing|CLOTHING/ };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "rag & bone", "rag and bone" and "ragbone" are one name. */
const loose = (name: string) => name.split(/[^\p{L}\d]+/u).filter(Boolean).map(escape).join(String.raw`(?:\s{0,2}(?:&|and)\s{0,2}|[\s.'’-]{0,3})`);
const pattern = (names: string[]) => new RegExp(`(?<![\\p{L}\\d'’])(?:${[...new Set(names.map(loose))].sort((a, b) => b.length - a.length).join('|')})(?:\\.com)?(?![\\p{L}\\d])`, 'giu');

/** The address also spells a store's name, except for the shops of used clothes: `secondhand.levi.com` would make an everyday word or a brand mean that one shop. */
export const storeNames = (stores: StoreManifest[]): StoreName[] => stores.map((m) => ({
  id: m.id, brand: BRAND[m.id] ?? m.name, many: m.group === 'multibrand' || m.group === 'resale', condition: m.condition,
  spelled: pattern([m.name, ...(ALIASES[m.id] ?? []), ...(m.worker === 'USED' ? [] : m.hosts.map((h) => h.split('.').sort((a, b) => b.length - a.length)[0]!))]), ...(EVERYDAY[m.id] ? { exact: EVERYDAY[m.id] } : {}),
}));
export const brandName = (brand: string): StoreName => ({ id: null, brand, many: false, condition: 'new', spelled: pattern([brand]) });

/** "Theory tee at Nordstrom" is a brand and a store. "Tee from Theory" names the store. */
export function findNames(input: string, names: StoreName[]): FoundNames {
  const hits = names.flatMap((name) => [...input.matchAll(name.spelled)].map((m) => ({ name, at: m.index, end: m.index + m[0].length, said: m[0] })))
    .sort((a, b) => (b.end - b.at) - (a.end - a.at) || a.at - b.at)
    .reduce<{ name: StoreName; at: number; end: number; said: string }[]>((kept, h) => (kept.some((k) => h.at < k.end && k.at < h.end) ? kept : [...kept, h]), [])
    .sort((a, b) => a.at - b.at);

  const found: FoundNames = { text: input, stores: [], brands: [] };
  let listEnd = -1;
  for (const h of hits) {
    const before = input.slice(Math.max(0, h.at - 12), h.at);
    const place = /(?:^|\s)(?:at|from|on|via|through)\s+(?:the\s+)?$/i.test(before) || (listEnd >= 0 && /^\s*(?:,|or|and|&|,\s*(?:or|and))\s*$/i.test(input.slice(listEnd, h.at)));
    if (h.name.exact && !place && !h.name.exact.test(h.said)) continue;
    if (h.name.id && (place || h.name.many)) {
      if (!found.stores.includes(h.name)) found.stores.push(h.name);
    } else if (!found.brands.includes(h.name.brand)) found.brands.push(h.name.brand);
    listEnd = place ? h.end : -1;
    found.text = found.text.slice(0, h.at) + ' '.repeat(h.end - h.at) + found.text.slice(h.end);
  }
  return found;
}
