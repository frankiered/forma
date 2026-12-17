import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedProduct, ParsedVariant } from '@/server/import/types';
import type { StoreAdapter } from './contract';
import { assemble, onHost, withoutQuery } from './shared';
import { NO_LABEL, isLegs, readTape, type Tape } from './used/tape';

/** The numbers of one piece as measurements. `flat` is a shop that lays every piece down, so that none of its numbers goes all the way around. */
export function tapeMeasurements({ taped, bare }: Tape, { category, flat }: { category?: CategoryId; flat?: boolean } = {}): Pick<ParsedProduct, 'measurements' | 'rejected'> & { notes: string[] } {
  const notes: string[] = [];
  if (bare.length) notes.push(`The seller wrote numbers without a unit (${bare.slice(0, 3).join(', ')}), so they were not used.`);
  const out: Pick<ParsedProduct, 'measurements' | 'rejected'> = { measurements: [], rejected: [] };
  for (const size of new Set(taped.map((t) => t.size))) {
    const rows = taped.filter((t) => t.size === size).map((t) => [t.name, t.value]);
    // Who measures a top lays it down. The waist of trousers is as often given all the way around.
    const chart = parseChart(rows, { size: size || NO_LABEL, category, reliability: 'retailer_product', kind: flat || !isLegs(category) ? 'garment_flat' : undefined, context: 'garment measurements' });
    out.measurements.push(...chart.measurements.map((m) => ({ ...m, method: m.method === 'circumference_halved' ? m.method : 'unstated' as const, excerpt: `Seller wrote: ${m.excerpt}` })));
    out.rejected.push(...chart.rejected);
    for (const q of chart.questions) notes.push(`The seller's measurements could not be read (${q} unclear).`);
  }
  return { ...out, notes };
}

/** A seller's own words about one piece. Only numbers whose measurement is named and whose unit is written count. */
export const sellerMeasurements = (text: string, size: string, category?: CategoryId) => tapeMeasurements(readTape(text, category, [size]), { category });

export const conditionOf = (...words: string[]): 'new' | 'used' | 'unknown' => {
  const s = words.join(' ').toLowerCase();
  if (/\blike[ -]new\b/.test(s)) return 'used';
  if (/\bnwt\b|\bnwot\b|new with|new without|newcondition|\bbrand new\b|\bnew\b(?! to)/.test(s) && !/used/.test(s)) return 'new';
  return /used|pre-?owned|not_nwt|excellent|very good|good condition|gently|worn/.test(s) ? 'used' : 'unknown';
};

/** Reads a resale listing from its schema.org data: one item, one size, the seller's shop name, sold when gone. */
export function resaleLinked({ id, label }: { id: string; label: string }, html: string, url: string, fetchedAt: string, extra: { size?: string; seller?: string; condition?: string } = {}): ParsedProduct {
  const $ = cheerio.load(html);
  const linked = linkedProduct($, url);
  const offer = (() => {
    for (const el of $('script[type="application/ld+json"]').toArray()) {
      const hit = /"itemCondition"\s*:\s*"([^"]+)"/.exec($(el).text());
      if (hit) return hit[1]!;
    }
    return '';
  })();
  const first = linked?.variants[0];
  const size = plain(extra.size ?? first?.size, 20);
  const stock = first?.availability ?? 'unknown';
  const variants: ParsedVariant[] = linked && first ? [{ ...first, size, availability: stock, note: stock === 'unknown' ? 'The listing does not say whether it is still available.' : '' }] : [];
  const description = linked?.description ?? '';
  const listed = $('script[type="application/ld+json"]').toArray().map((el) => /"seller"\s*:\s*\{[^}]*?"name"\s*:\s*"([^"]{1,60})"/.exec($(el).text())?.[1]).find(Boolean);
  const seller = plain(extra.seller ?? listed, 60).replace(/^@/, '');
  const condition = conditionOf(extra.condition ?? '', offer);
  const own = sellerMeasurements(description, size, categoryFrom(linked?.name ?? '') ?? undefined);
  const product = assemble({
    retailer: id, url, title: linked?.name ?? '', brand: linked?.brand ?? '', variants, fetchedAt, composition: linked?.composition || undefined, fitText: description.slice(0, 400), imageUrl: linked?.image ?? null,
    condition, ...(seller ? { seller } : {}), ...(stock === 'out_of_stock' ? { sold: true } : {}),
    notes: [`${label} listings are single used or one-off items. The measurements below, if any, are the seller's own words for this item.`, ...own.notes],
  }, description, []);
  if (condition !== 'unknown') product.evidence.push({ field: 'condition', value: condition, excerpt: extra.condition || offer, reliability: 'retailer_product' });
  return { ...product, measurements: own.measurements, rejected: [...product.rejected, ...own.rejected] };
}

const listing = (address: string) => {
  const path = new URL(address).pathname.replace(/\/$/, '');
  return path.match(/\d{6,}/g)?.at(-1) ?? path.split('/').at(-1);
};

/** A resale shop that refuses automated requests. Nothing is asked of it: the listing the person has open is read from its schema.org data. */
export const resaleStore = ({ id, label, host }: { id: string; label: string; host: string }): StoreAdapter => ({
  id, label, matches: onHost(host), canonical: withoutQuery,
  parse(sources, url, fetchedAt) {
    const html = sources[0]?.text ?? '';
    const product = resaleLinked({ id, label }, html, url, fetchedAt);
    const shown = cheerio.load(html)('link[rel="canonical"]').attr('href');
    if (!shown || listing(new URL(shown, url).href) === listing(url)) return product;
    return { ...product, variants: [], measurements: [], sold: undefined, notes: [...product.notes, 'This page belongs to another listing than the address asked for, so nothing was read from it.'] };
  },
});
