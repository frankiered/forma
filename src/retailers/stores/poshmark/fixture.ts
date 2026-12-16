/** Invented listing that copies the structure of a Poshmark listing page: schema.org Product, a closet link, and the embedded page state. */
export const POSH_ID = '6b0000000000000000000abc';

interface Options {
  description?: string; size?: string; condition?: string; availability?: string; itemCondition?: string; inventory?: string; quantity?: number; id?: string; seller?: string;
}

export function poshFixture(o: Options = {}): string {
  const id = o.id ?? POSH_ID;
  const description = o.description ?? 'Soft cotton crew tee. Color/Pattern: Navy  Material: 100% cotton. Pit to pit 20 in, length 28 in.';
  const ld = {
    '@context': 'https://schema.org/', '@type': 'Product', sku: id, productID: id, name: 'Demo Brand Mens Crew Tee', image: 'https://images.example/posts/a.jpg', description, color: 'Blue',
    offers: { '@type': 'Offer', priceCurrency: 'USD', price: '24.0', availability: o.availability ?? 'https://schema.org/InStock', itemCondition: o.itemCondition ?? 'https://schema.org/UsedCondition', url: `https://poshmark.com/listing/Demo-Tee-${id}` },
    brand: { '@type': 'Brand', name: 'Demo Brand' },
  };
  const state = `{"listingDetails":{"id":"${id}","creator_id":"x","status":"published","inventory":{"status":"${o.inventory ?? 'available'}","multi_item":false,"size_quantities":[{"size_id":"${o.size ?? 'L'}","quantity_available":${o.quantity ?? 1},"quantity_sold":0}],"multi_item":false},"title":"Demo Brand Mens Crew Tee","brand":"DEMO BRAND"${o.condition === '' ? '' : `,"condition":"${o.condition ?? 'not_nwt'}"`}}}`;
  return `<html><head><title>Demo Tee | Poshmark</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>
<div class="listing-closet-profile-redesign"><a href="/closet/${o.seller ?? 'demo_closet'}" data-et-name="seller" aria-label="@${o.seller ?? 'demo_closet'}"></a></div>
<script>window.__INITIAL_STATE__={"$_listing_details":${state}}</script></body></html>`;
}
