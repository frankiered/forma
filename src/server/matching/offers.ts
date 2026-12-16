import { storeById } from '@/retailers';
import type { Availability } from '../import/types';
import type { Listing } from './same';

export type OfferListing = Pick<Listing, 'id' | 'retailer' | 'url' | 'condition' | 'seller' | 'sold' | 'variants'>;
export interface Offer { listingId: string; url: string; colour: string; size: string; price: number | null }
/** Offers that may be compared with each other: one seller, one currency, one condition, one stock state. */
export interface OfferGroup { seller: string; store: string; currency: string; condition: 'new' | 'used' | 'unknown'; availability: Availability; from: number | null; offers: Offer[] }

/** Who sells it, and the store it is on. A marketplace is a store with many sellers. */
export function sellerOf(p: Pick<Listing, 'retailer' | 'url' | 'seller'>): { seller: string; store: string } {
  const store = storeById(p.retailer)?.name ?? (URL.canParse(p.url) ? new URL(p.url).hostname.replace(/^www\./, '') : '');
  return { seller: p.seller || store, store };
}

const STOCK: Availability[] = ['in_stock', 'unknown', 'out_of_stock'];

/** Puts offers side by side without mixing what cannot be compared. Every used piece stands alone, even from the same seller. */
export function groupOffers(listings: OfferListing[]): OfferGroup[] {
  const groups = new Map<string, OfferGroup>();
  for (const p of listings) {
    const { seller, store } = sellerOf(p);
    const usual = storeById(p.retailer)?.condition;
    const condition = p.condition && p.condition !== 'unknown' ? p.condition : usual && usual !== 'mixed' ? usual : 'unknown';
    for (const v of p.variants) {
      const availability = p.sold ? 'out_of_stock' : v.availability;
      const key = [store, seller, v.currency, condition, availability, condition === 'used' ? p.id : ''].join('|');
      const group = groups.get(key) ?? { seller, store, currency: v.currency, condition, availability, from: null, offers: [] };
      group.offers.push({ listingId: p.id, url: v.url || p.url, colour: v.colour, size: [v.size, v.length].filter(Boolean).join(' '), price: v.price });
      if (v.price !== null) group.from = Math.min(group.from ?? Infinity, v.price);
      groups.set(key, group);
    }
  }
  // Prices in two currencies are never ranked against each other.
  return [...groups.values()].sort((a, b) => STOCK.indexOf(a.availability) - STOCK.indexOf(b.availability) || Number(a.condition === 'used') - Number(b.condition === 'used') || a.currency.localeCompare(b.currency) || (a.from ?? Infinity) - (b.from ?? Infinity) || a.seller.localeCompare(b.seller));
}
