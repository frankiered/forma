import * as cheerio from 'cheerio';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';
import type { StoreAdapter } from './contract';
import { assemble, onHost, sizesOf, tableCharts, visibleText } from './shared';

interface OpenPageStore {
  id: string; label: string; host: string;
  /** Only for a house that sells its own label. Shops with many makers leave it out. */
  brand?: string;
  /** Query fields that are part of the address, not tracking. */
  keep?: string[];
  /** Finds the shop's own item number in an address. */
  item?: RegExp;
  condition?: 'new';
}

const WORDS = /^(.+?)\s+(short|regular|long|tall|petite)$/i;
const SUITS: Record<string, string> = { S: 'Short', R: 'Regular', L: 'Long' };
const MAKER_CODE = /(?:designer|brand|maker|manufacturer)(?:['’]s)?\s+(?:style|product)\s*(?:id|code|number|no\.?)?\s*[:#]?\s*([A-Za-z0-9][\w./-]{2,30})/i;

/** "M Short" and "42R" are a size and a length, not one size. */
export function withLength(v: ParsedVariant): ParsedVariant {
  const words = WORDS.exec(v.size);
  if (words) return { ...v, size: words[1]!, length: words[2]![0]!.toUpperCase() + words[2]!.slice(1).toLowerCase() };
  const suit = /^(\d{2})([SRL])$/.exec(v.size);
  return suit ? { ...v, size: suit[1]!, length: SUITS[suit[2]!] } : v;
}

const OTHERS = /^(you (may|might) also|recommended|recently viewed|complete the (look|outfit)|customers also|similar (items|styles|products)|more from|more like this|(wear|pair|style) it with|shop the look|(customer )?reviews?\b|ratings)/i;

/** The words about this product: from its name down to the first block about other products or other people's opinions. */
function ownWords($: cheerio.CheerioAPI, title: string): string {
  const lines = visibleText($).split('\n');
  const heading = plain($('h1').first().text()).toLowerCase();
  const start = lines.findIndex((l) => l.toLowerCase() === title.toLowerCase() || (!!heading && l.toLowerCase() === heading));
  const rest = lines.slice(Math.max(start, 0));
  const end = rest.findIndex((l, i) => i > 0 && OTHERS.test(l));
  return rest.slice(0, end < 0 ? 400 : end).join('\n');
}

/**
 * A shop that refuses automated requests. There is no `read`, so nothing is ever asked of it.
 * The page the person has open is read from schema.org data and standard page tags, which are public formats and not a guess at the shop's own markup.
 */
export function openPageStore({ id, label, host, brand, keep = [], item, condition }: OpenPageStore): StoreAdapter {
  const numberIn = (address: string) => (item ? (item.exec(address)?.[1] ?? '') : '');
  const canonical = (url: URL) => {
    const kept = keep.flatMap((k) => (url.searchParams.get(k) ? [`${k}=${encodeURIComponent(url.searchParams.get(k)!)}`] : []));
    return `https://${url.host}${url.pathname.replace(/\/$/, '') || '/'}${kept.length ? `?${kept.join('&')}` : ''}`;
  };
  return {
    id, label, matches: onHost(host), canonical,
    parse(sources, url, fetchedAt) {
      const $ = cheerio.load((sources.find((s) => s.kind === 'page') ?? sources[0])?.text ?? '');
      const linked = linkedProduct($, url);
      const meta = (name: string) => plain($(`meta[property="${name}"],meta[name="${name}"]`).first().attr('content'), 400);
      const listed = meta('product:price:amount');
      const notes: string[] = [];
      if (!linked && !/^product/i.test(meta('og:type')) && !listed) {
        return assemble({ retailer: '', url, title: '', brand: '', variants: [], fetchedAt, category: 'tshirt', notes: ['The page had no product data, so nothing was read from it. Open the product itself and send that page.'] }, '', []);
      }
      const shown = $('link[rel="canonical"]').attr('href') ?? '';
      const other = !!numberIn(url) && !!numberIn(shown) && numberIn(shown) !== numberIn(url);
      if (other) notes.push('The page still showed another product than its address, so sizes and prices were not read. Reload it and send it again.');

      const tagged: ParsedVariant[] = /^\d+(\.\d{1,2})?$/.test(listed) ? [{ colour: '', size: '', price: Number(listed), currency: meta('product:price:currency').toUpperCase().slice(0, 3), availability: 'unknown', note: '', url }] : [];
      const variants = other ? [] : (linked?.variants.length ? linked.variants : tagged).map(withLength);
      if (variants.length && variants.every((v) => v.price === null)) notes.push('The page shows no price.');

      const named = linked?.brand || meta('product:brand');
      const maker = brand ?? (named.toLowerCase() === label.toLowerCase() ? '' : named);
      const text = [linked?.description, ownWords($, linked?.name ?? '')].filter(Boolean).join('\n');
      const printed = MAKER_CODE.exec(text);
      // A shop that repeats its own stock number as the maker's code has not given a maker's code.
      const code = printed?.[1] ?? (linked?.mpn && linked.mpn !== linked.sku && linked.mpn !== numberIn(url) ? linked.mpn : undefined);
      const image = linked?.image ?? meta('og:image');
      return assemble({
        retailer: id, url, title: linked?.name || meta('og:title'), brand: maker, reference: numberIn(url), composition: linked?.composition || undefined, variants, notes, fetchedAt,
        imageUrl: /^https:\/\//.test(image ?? '') ? image : null, fitText: (linked?.description ?? meta('og:description')).slice(0, 400), ...(condition ? { condition } : {}),
        ...(code ? { styleCode: code, evidence: [{ field: 'styleCode', value: code, excerpt: printed?.[0] ?? `mpn ${code}`, reliability: 'retailer_product' as const }] } : {}),
      }, text, other ? [] : tableCharts($, sizesOf(variants), linked?.name || meta('og:title')));
    },
  };
}
