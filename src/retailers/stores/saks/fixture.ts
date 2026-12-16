// Invented product. It copies the structure of schema.org Product data, which is all the person's open page is read from.
const ld = {
  '@context': 'https://schema.org', '@type': 'ProductGroup', name: 'Test Crew Tee', description: 'A cotton jersey tee. 100% cotton.', brand: { '@type': 'Brand', name: 'Acme Basics' },
  image: ['https://images.example.com/test.jpg'], hasVariant: [
    { '@type': 'Product', color: 'Ink', size: 'M Short', offers: { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/InStock' } },
    { '@type': 'Product', color: 'Ink', size: 'M', offers: { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/OutOfStock' } },
    { '@type': 'Product', color: 'Ink', size: 'L Tall', offers: { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/InStock' } },
    { '@type': 'Product', color: 'Ink', size: '42R', offers: { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/InStock' } },
  ],
};
export const page = (extra = '') => `<!doctype html><html><head><meta property="og:site_name" content="Saks Fifth Avenue"><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>Test Crew Tee</h1>${extra}</body></html>`;
export const shell = '<!doctype html><html><head><title></title></head><body><script>window.challenge = 1;</script></body></html>';
