import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, visibleText } from '@/retailers/shared';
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
 * Bloomingdale’s refuses ordinary requests (see manifest), so this reads the page the person already has open: schema.org data only.
 * Not tested on a real page.
 */
const store: StoreAdapter = {
  id: 'bloomingdales', label: 'Bloomingdale’s', matches: onHost('bloomingdales.com'),
  canonical: (url) => `https://${url.host}${url.pathname.replace(/\/$/, '')}${url.searchParams.get('ID') ? `?ID=${url.searchParams.get('ID')}` : ''}`,
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const notes = linked ? [] : ['The page had no product data, so nothing was read from it.'];
    return assemble({
      retailer: 'bloomingdales', url, title: linked?.name ?? '', brand: linked?.brand ?? '', variants: (linked?.variants ?? []).map(withLength), fetchedAt, notes,
      composition: linked?.composition || undefined, imageUrl: linked?.image ?? null, fitText: linked?.description.slice(0, 400) ?? '', reference: new URL(url).searchParams.get('ID') ?? '',
    }, linked ? `${linked.description}\n${visibleText($)}` : '', []);
  },
};

export default store;
