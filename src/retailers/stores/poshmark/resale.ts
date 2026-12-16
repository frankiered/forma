import * as cheerio from 'cheerio';
import { assemble } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedProduct, ParsedVariant } from '@/server/import/types';

/** Names a measurement and gives its number, with a unit when the seller wrote one. */
const SELLER_LINE = /\b(pit[\s-]*to[\s-]*pit|ptp|armpit to armpit|chest|shoulders?|sleeves?(?: length)?|(?:total |body |shirt )?length|waist|hem)\s*[:=-]?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(inches|inch|in\b(?!\s+[a-z])|"|cm\b)?/gi;
/** The word "in" alone is nearly always a preposition, as in "size L in great condition", so it counts only in brackets. */
const STATED_UNIT = /\b(?:measurements?|measured|measuring|dimensions?|sizes?)\b[^.\n]{0,40}?(?:\b(inches|inch|cm|centimeters|centimetres)\b|\((in|cm)\.?\))/i;

/**
 * A seller's own words about one item. Only numbers whose measurement is named and whose unit is written count.
 * A bare number takes the unit only when the text says what its measurements are in.
 */
export function sellerMeasurements(text: string, size: string): Pick<ParsedProduct, 'measurements' | 'rejected'> & { notes: string[] } {
  const found = STATED_UNIT.exec(text);
  const stated = (found?.[1] ?? found?.[2])?.toLowerCase();
  const fallback = stated ? (/^c/.test(stated) ? 'cm' : 'in') : null;
  const rows: string[][] = [];
  const skipped: string[] = [];
  for (const m of text.matchAll(SELLER_LINE)) {
    const label = /^ptp$/i.test(m[1]!) ? 'pit to pit' : m[1]!.replace(/[\s-]+/g, ' ');
    const unit = m[3] ? (/^c/i.test(m[3]) ? 'cm' : 'in') : fallback;
    if (unit) rows.push([label, `${m[2]} ${unit}`]);
    else skipped.push(`${label} ${m[2]}`);
  }
  const notes: string[] = [];
  if (skipped.length) notes.push(`The seller wrote numbers without a unit (${skipped.slice(0, 3).join(', ')}), so they were not used.`);
  if (!rows.length) return { measurements: [], rejected: [], notes };
  const chart = parseChart(rows, { size, reliability: 'retailer_product', kind: 'garment_flat', context: 'garment measurements' });
  const measurements = chart.measurements.map((m) => ({ ...m, method: 'unstated' as const, excerpt: `Seller wrote: ${m.excerpt}` }));
  for (const q of chart.questions) notes.push(`The seller's measurements could not be read (${q} unclear).`);
  return { measurements, rejected: chart.rejected, notes };
}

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
  const own = sellerMeasurements(description, size);
  const product = assemble({
    retailer: id, url, title: linked?.name ?? '', brand: linked?.brand ?? '', variants, fetchedAt, composition: linked?.composition || undefined, fitText: description.slice(0, 400), imageUrl: linked?.image ?? null,
    condition, ...(seller ? { seller } : {}), ...(stock === 'out_of_stock' ? { sold: true } : {}),
    notes: [`${label} listings are single used or one-off items. The measurements below, if any, are the seller's own words for this item.`, ...own.notes],
  }, description, []);
  if (condition !== 'unknown') product.evidence.push({ field: 'condition', value: condition, excerpt: extra.condition || offer, reliability: 'retailer_product' });
  return { ...product, measurements: own.measurements, rejected: [...product.rejected, ...own.rejected] };
}
