// Invented page with standard schema.org data. The real shop refuses automated requests, so its true markup was never seen.
export const URL_LULU = 'https://shop.lululemon.com/p/men-ss-tops/Sample-Tee/_/prod00000000';

export const page = `<html><head>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: 'Sample Training Tee', brand: { '@type': 'Brand', name: 'lululemon' },
  description: 'An invented tee. 88% Polyester, 12% Elastane.', image: 'https://images.example/lulu/sample.jpg', color: 'Black',
  offers: [
    { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/InStock', size: 'S' },
    { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/OutOfStock', size: 'M' },
  ],
})}</script></head><body><h1>Sample Training Tee</h1></body></html>`;
