// Invented product that copies the structure of the shop's page: schema.org data, a visible fabric list and a search page.
const offer = (size: string, id: number, stock: string) =>
  ({ '@type': 'Offer', availability: `https://schema.org/${stock}`, price: 38, priceCurrency: 'USD', sku: `XX1-101-${size}`, url: `https://www.cutsclothing.com/products/sample-tee-chalk?variant=${id}` });
export const product = `<html><head><title>Sample Tee | Cuts Clothing</title>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Cuts' })}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', brand: { '@type': 'Brand', name: 'Cuts Clothing' }, description: 'A plain tee. ...', image: ['https://cdn.shopify.com/s/files/sample.jpg'],
  name: 'Sample Curve-Hem Tee | Chalk Signature-fit PYCA Pro', sku: 'XX1-101-S', url: 'https://www.cutsclothing.com/products/sample-tee-chalk',
  offers: [offer('S', 1, 'InStock'), offer('M', 2, 'OutOfStock'), offer('XL', 3, 'InStock'), { ...offer('XXL', 4, 'InStock'), sku: 'XX1-101' }],
})}</script></head>
<body><h1>Sample Curve-Hem Tee</h1><div><p>PYCA Pro</p><ul><li><p>62% polyester, 33% cotton, &amp; 5% spandex</p></li><li><p>Curved hem</p></li></ul></div></body></html>`;
export const pack = product.replace(/Sample Curve-Hem Tee \| Chalk Signature-fit PYCA Pro/g, 'Essential Tee 3-Pack | Mixed');
/** The real results are drawn by a script. The only plain list of them is in the page's schema.org data. */
export const search = `<html><head><script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'SearchResultsPage', url: '/search?q=tee', mainEntity: { '@type': 'ItemList', itemListElement: [
    '/products/sample-tee-chalk', '/products/sample-tee-chalk?variant=2', '/products/gift-card', '/products/black-crew-curve-hem', 'https://elsewhere.example/products/nope', '/collections/all',
  ].map((url, i) => ({ '@type': 'ListItem', position: i + 1, url })) },
})}</script></head><body><a href="/products/gift-card">g</a></body></html>`;
