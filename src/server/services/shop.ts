import type { z } from 'zod';
import type { chartInput, chartResult, checkout, store } from '@/contract/v1';
import { FIELD_LABELS } from '@/engine/settings';
import { STORE_MANIFESTS, adapterFor, storeFor } from '@/retailers';
import { parseChart } from '../import/chart';
import { checkAddress } from '../net/check';
import { isStale, stockOf } from './analysis';
import { Problem } from './problem';
import { sizeName, type Product } from './products';

// Stores ------------------------------------------------------------------------------
/** What each store allows, as it was last checked. The totals count how reading a page goes. */
export function listStores(): { items: z.output<typeof store>[]; totals: Record<string, number> } {
  const totals: Record<string, number> = {};
  for (const m of STORE_MANIFESTS) totals[m.capabilities.import.status] = (totals[m.capabilities.import.status] ?? 0) + 1;
  return { items: STORE_MANIFESTS.map(({ id, name, group, home, condition, searchUrl, capabilities }) => ({ id, name, group, home, condition, searchUrl, capabilities })), totals };
}

// Charts ------------------------------------------------------------------------------
export function readChart({ text, options }: z.output<typeof chartInput>): z.output<typeof chartResult> {
  const { questions, measurements, bodyRanges, rejected } = parseChart(text, options);
  return {
    questions, bodyRanges, leftOut: rejected,
    measurements: measurements.map(({ size, field, cm, originalValue, originalUnit, method, landmark, excerpt }) => ({ size, field, label: FIELD_LABELS[field as keyof typeof FIELD_LABELS] ?? field, cm, originalValue, originalUnit, method, landmark, excerpt })),
  };
}

// The way to the shop -------------------------------------------------------------------
/** The address, if it belongs to the shop the product came from. A page can name any address it likes. */
function atSameShop(address: string | null | undefined, home: URL): string | null {
  try {
    const url = checkAddress(address ?? '');
    const shop = storeFor(home);
    return (shop ? storeFor(url)?.id === shop.id : url.hostname === home.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Where to buy it. The exact color and size are claimed only when the shop gives that choice an address of its own.
 * Nothing is asked of the shop here, and nothing is ordered.
 */
export function wayToShop(p: Product, choice: { colour: string; size: string }): z.output<typeof checkout> {
  if (!p.canonicalUrl) throw new Problem('invalid', 'This piece was typed in by hand, so there is no shop page to open.');
  const home = checkAddress(p.canonicalUrl);
  const [colour, size] = [choice.colour.toLowerCase(), choice.size.toLowerCase()];
  const ofColour = p.variants.filter((v) => !colour || v.colour.toLowerCase() === colour);
  const picked = ofColour.filter((v) => !size || sizeName(v).toLowerCase() === size || v.size.toLowerCase() === size);
  const ownAddress = (list: Product['variants']): string | null => {
    const url = list[0]?.sourceUrl;
    const alone = !!url && url !== p.canonicalUrl && list.every((v) => v.sourceUrl === url) && p.variants.every((v) => list.includes(v) || v.sourceUrl !== url);
    return alone ? atSameShop(url, home) : null;
  };
  const exact = choice.size && picked.length === 1 ? atSameShop(adapterFor(home).selectUrl?.(p.canonicalUrl, { colour: picked[0]!.colour, size: picked[0]!.size }), home) ?? ownAddress(picked) : null;
  const inColour = exact || !choice.colour ? null : ownAddress(ofColour);
  const stock = stockOf(picked, p.sold);
  const named = picked.length === 1 ? picked[0]!.colour || choice.colour : choice.colour;
  const left = [choice.colour, choice.size && `size ${choice.size}`].filter(Boolean).join(' and ');
  return {
    url: exact ?? inColour ?? home.href, selects: exact ? 'color_and_size' : inColour ? 'color' : 'nothing', colour: named, size: choice.size,
    price: stock.priceFrom, currency: picked.find((v) => v.price !== null)?.currency || p.currency, availability: stock.availability, checkedAt: p.fetchedAt, stale: isStale(p.fetchedAt),
    message: exact ? `It opens with ${[named, `size ${choice.size}`].filter(Boolean).join(', ')} chosen.` : inColour ? `It opens in ${choice.colour}.${choice.size ? ` Choose size ${choice.size} there.` : ''}` : `It opens the page of this piece.${left ? ` Choose ${left} there.` : ''}`,
  };
}
