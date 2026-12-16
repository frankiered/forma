import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, visibleText, withoutQuery } from '@/retailers/shared';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';

const LENGTHS: Record<string, string> = { short: 'Short', regular: 'Regular', long: 'Long', tall: 'Tall', petite: 'Petite' };
const SUIT_LENGTHS: Record<string, string> = { S: 'Short', R: 'Regular', L: 'Long' };

/** "M Short" and "42R" are a size and a length. They are not one size. */
function withLength(v: ParsedVariant): ParsedVariant {
  const words = /^(.+?)\s+(short|regular|long|tall|petite)$/i.exec(v.size);
  if (words) return { ...v, size: words[1]!, length: LENGTHS[words[2]!.toLowerCase()] };
  const suit = /^(\d{2})([SRL])$/.exec(v.size);
  return suit ? { ...v, size: suit[1]!, length: SUIT_LENGTHS[suit[2]!] } : v;
}

/**
 * Saks Fifth Avenue refuses ordinary requests (see manifest), so this reads the page the person already has open: schema.org data only.
 * Not tested on a real page.
 */
const store: StoreAdapter = {
  id: 'saks', label: 'Saks Fifth Avenue', matches: onHost('saksfifthavenue.com'),
  canonical: (url) => withoutQuery(url),
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const notes = linked ? [] : ['The page had no product data, so nothing was read from it.'];
    return assemble({
      retailer: 'saks', url, title: linked?.name ?? '', brand: linked?.brand ?? '', variants: (linked?.variants ?? []).map(withLength), fetchedAt, notes,
      composition: linked?.composition || undefined, imageUrl: linked?.image ?? null, fitText: linked?.description.slice(0, 400) ?? '', reference: /-(\d{8,})\.html$/.exec(new URL(url).pathname)?.[1] ?? '',
    }, linked ? `${linked.description}\n${visibleText($)}` : '', []);
  },
};

export default store;
