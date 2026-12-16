// Invented product. The structure copies the schema.org ProductGroup a Shopify shop puts in its product page.
const child = (size: string, availability: string) => ({
  '@type': 'Product', name: `Test Crew Tee - Navy / ${size}`, sku: `TEST-NVY-${size}`, color: 'Navy', size,
  offers: { '@type': 'Offer', priceCurrency: 'USD', price: '78.00', availability: `http://schema.org/${availability}` },
});
export const productPage = `<html><head><script type="application/ld+json">${JSON.stringify({
  '@context': 'http://schema.org/', '@type': 'ProductGroup', name: 'Test Crew Tee', brand: { '@type': 'Brand', name: 'Theory' },
  description: 'A relaxed tee in 100% cotton.', image: ['https://cdn.example.net/test.jpg'],
  hasVariant: [child('S', 'InStock'), child('M', 'OutOfStock'), child('L', 'InStock')],
})}</script></head><body><h1>Test Crew Tee</h1></body></html>`;
