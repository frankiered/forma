// Invented page with standard schema.org data. The real shop refuses automated requests, so its true markup was never seen.
export const URL_YOOX = 'https://www.yoox.com/us/00000000XX/item';

const product = (brand: unknown) => ({
  '@context': 'https://schema.org', '@type': 'Product', name: 'COTTON JERSEY T-SHIRT', ...(brand ? { brand } : {}), description: 'Jersey, logo, solid colour, round collar, short sleeves. 100% Cotton.',
  image: 'https://cdn.example/yoox/sample.jpg', color: 'White', size: ['S', 'M', 'L'],
  offers: { '@type': 'Offer', price: 24, priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
});

export const page = (brand: unknown = { '@type': 'Brand', name: 'Sample Label' }) => `<html><head>
<meta property="og:site_name" content="YOOX"><meta property="og:title" content="Sample Label T-shirt - Men - YOOX">
<script type="application/ld+json">${JSON.stringify(product(brand))}</script></head><body><h1>T-shirt</h1></body></html>`;
