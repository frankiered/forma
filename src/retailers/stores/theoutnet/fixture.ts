// Invented product shaped like the shop's page: schema.org offers whose address names the size and colour. Not a copy of a real page.
export const URL_OUTNET = 'https://www.theoutnet.com/en-us/products/sample-brand-logo-print-cotton-jersey-t-shirt';

const offer = (size: string, stock: string, price = 98) => ({
  '@type': 'Offer', availability: `https://schema.org/${stock}`, price, priceCurrency: 'USD', sku: `0000-${size}`,
  url: `https://theoutnet.com/en-us/products/sample-brand-logo-print-cotton-jersey-t-shirt?Shirt+Size=${size}&Color=Off+White`,
});

export const page = (sizeWord = 'Shirt Size') => `<html><head>
<script type="application/ld+json">{"@type":"Organization","name":"The Outnet ","url":"https://theoutnet.com/x"}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: 'Sample Brand Logo-Print Cotton-Jersey T-Shirt', brand: { '@type': 'Brand', name: 'Sample Brand' },
  description: 'An invented tee. Expertly crafted in Portugal...', image: ['https://cdn.shopify.com/s/files/sample.jpg'], sku: '0000-XS',
  offers: [offer('XL', 'OutOfStock'), offer('M', 'InStock'), offer('S', 'InStock')].map((o) => ({ ...o, url: o.url.replace('Shirt+Size', sizeWord.replace(' ', '+')) })),
})}</script></head><body><h1>Sample Brand Logo-Print Cotton-Jersey T-Shirt</h1>
<p>Model is 185cm and is wearing a Medium</p></body></html>`;

export const listing = `<html><body><script>{"items":[{"url":"/products/sample-brand-logo-print-cotton-jersey-t-shirt"},{"url":"/products/other-brand-checked-flannel-shirt"},
{"url":"/products/third-brand-cotton-tee-black"},{"url":"/products/sample-brand-logo-print-cotton-jersey-t-shirt"},{"url":"https://evil.example/products/x-t-shirt"}]}</script></body></html>`;
