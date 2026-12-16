// Invented product. The structure copies what Shopbop pages carry: schema.org ProductGroup, hydration data, one size table.
const ld = {
  '@context': 'https://schema.org', '@type': 'ProductGroup', productGroupID: 'ACMEX1234', name: 'Test Crew Tee', url: '/test-crew-tee-acme/vp/v=1/1500000001.htm', variesBy: ['https://schema.org/color'],
  hasVariant: [
    { '@type': 'Product', sku: 'ACMEX1234A1', name: 'Test Crew Tee - Ink', color: 'Ink', offers: { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/InStock' } },
    { '@type': 'Product', sku: 'ACMEX1234B2', name: 'Test Crew Tee - Chalk', color: 'Chalk', offers: { '@type': 'Offer', price: 58, priceCurrency: 'USD', availability: 'https://schema.org/OutOfStock' } },
  ],
  description: 'A soft crew tee in a cotton jersey.', brand: { '@type': 'Brand', name: 'Acme Basics' }, image: ['https://m.media-amazon.com/images/G/01/Shopbop/p/prod/test_2-0.jpg'],
};
const hydrate = {
  requestId: 'x', product: {
    colors: [{ colorSin: '1', name: 'Ink', inStock: true, sizeSins: ['s1', 's2', 's3'] }, { colorSin: '2', name: 'Chalk', inStock: false, sizeSins: ['s1', 's2'] }],
    sizes: [{ name: 'S', sizeSins: ['s1'] }, { name: 'M', sizeSins: ['s2'] }, { name: 'L', sizeSins: ['s3'] }],
  },
};
const table = `<table data-testid="brand-measurement-table"><tbody><tr><th>Brand Size (US)</th><th>Chest (in)</th><th>Waist (in)</th></tr>
<tr><td>S</td><td>35 - 37</td><td>29 - 31</td></tr><tr><td>M</td><td>38 - 40</td><td>32 - 34</td></tr><tr><td>L</td><td>41 - 43</td><td>35 - 37</td></tr></tbody></table>`;

export const page = (extra = '') => `<!doctype html><html><head>
<meta property="og:title" content="Acme Basics Test Crew Tee | Shopbop"><meta property="og:site_name" content="Shopbop">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script>window.addEventListener('DOMContentLoaded', function() { window.__shopbop_sca_hydrate__=${JSON.stringify(hydrate)}; });</script></head>
<body><h1>Test Crew Tee</h1><div><div>Acme Basics Size Guide</div>${table}</div>
<ul><li>Fabric: Soft cotton jersey</li><li>Shell: 100% cotton</li><li>Machine wash</li></ul><div>Style #</div><div>ACMEX1234</div>${extra}</body></html>`;
