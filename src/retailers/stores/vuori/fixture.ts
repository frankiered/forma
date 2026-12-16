// Invented product shaped like the shop's page: schema.org data plus a Next.js data block. Not a copy of a real page.
export const URL_VUORI = 'https://vuoriclothing.com/products/sample-tech-tee';

const ld = {
  '@context': 'https://schema.org', '@type': 'ProductGroup', name: 'Sample Tech Tee', brand: { '@type': 'Brand', name: 'Vuori' }, material: '90% Polyester, 10% Elastane',
  description: 'An invented performance tee.', image: 'https://cdn.shopify.com/s/files/sample.png',
  hasVariant: ['S', 'M', 'L'].map((size, i) => ({
    '@type': 'Product', name: `Sample Tech Tee - Black - ${size}`, color: 'Black', size, sku: `X${size}`,
    offers: { '@type': 'Offer', availability: i === 1 ? 'OutOfStock' : 'InStock', priceCurrency: 'USD', price: 58, url: `${URL_VUORI}?objectId=${i}` },
  })),
};

const guide = {
  rows: [{ displayLabel: 'Chest', cells: [
    { size: 'S', in: '37-39', cm: '94-99' }, { size: 'M', in: '39-41', cm: '99-104' }, { size: 'L', in: '41-43', cm: '104-109' },
  ] }],
  howToMeasure: '<p>Wrap the tape around your body.</p>', heading: "Men's Size Guide",
};

export const next = (chart: unknown = guide) => JSON.stringify({ props: { pageProps: { product: { fit: 'Classic', fitNotes: { note2: 'Modern athletic fit', note3: '29" body length' } }, productSizeChart: chart } } });

export const page = (chart?: unknown, extra = '') => `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>Sample Tech Tee</h1>
<script id="__NEXT_DATA__" type="application/json">${next(chart)}</script>${extra}</body></html>`;
