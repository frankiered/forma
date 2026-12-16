/** Invented schema.org listing. Not a copy of a real Vestiaire Collective page. */
export function vestiaireFixture(o: { availability?: string; itemCondition?: string; size?: string; description?: string; canonical?: string; seller?: string } = {}): string {
  const ld = {
    '@context': 'https://schema.org', '@type': 'Product', name: 'Demo Brand Crew Tee', brand: { '@type': 'Brand', name: 'Demo Brand' }, image: 'https://images.example/a.jpg', size: o.size ?? 'M', color: 'Navy',
    description: o.description ?? 'Cotton tee. 100% cotton. Pit to pit 20 in, length 28 in.',
    offers: { '@type': 'Offer', price: '31.5', priceCurrency: 'USD', availability: o.availability ?? 'https://schema.org/InStock', itemCondition: o.itemCondition ?? 'https://schema.org/UsedCondition', seller: { '@type': 'Organization', name: o.seller ?? 'demo_shop' } },
  };
  return `<html><head><link rel="canonical" href="${o.canonical ?? 'https://www.vestiairecollective.com/men-clothing/t-shirts/demo-brand/demo-tee-12345678.shtml'}"><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body></body></html>`;
}
