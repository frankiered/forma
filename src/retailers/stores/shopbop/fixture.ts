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

/** What the shop measured on the one size in its studio, and its note on the fit. */
export const measured = (size: string, lines: string[], note = '') => `<dl><div><dt>Fit:</dt><dd data-testid="fit-info-fit"><span><span>${note}</span></span></dd></div><dt>Model measurements:</dt><dd>Size ${size}: Sam (6&#x27;1&quot;) usually wears size ${size}</dd></dl>
<dl><dt>Measurements from size ${size}</dt><dd>${lines.map((l) => `<span>${l}</span>`).join('<br/>')}</dd></dl>`;
/** Jeans, sold by the inch, with the maker's table for them. */
export const jeansPage = (rows: string[][], lines: string[]) => page(measured('31', lines)).replaceAll('Test Crew Tee', 'Test Slim Jeans').replace(table, `<table data-testid="brand-measurement-table"><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
  .replace(/"sizes":\[.*?\]\}\]/, '"sizes":[{"name":"30","sizeSins":["s1"]},{"name":"31","sizeSins":["s2"]},{"name":"32X34","sizeSins":["s3"]}]');

export const page = (extra = '') => `<!doctype html><html><head>
<meta property="og:title" content="Acme Basics Test Crew Tee | Shopbop"><meta property="og:site_name" content="Shopbop">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script>window.addEventListener('DOMContentLoaded', function() { window.__shopbop_sca_hydrate__=${JSON.stringify(hydrate)}; });</script></head>
<body><h1>Test Crew Tee</h1><div><div>Acme Basics Size Guide</div>${table}</div>
<ul><li>Fabric: Soft cotton jersey</li><li>Shell: 100% cotton</li><li>Machine wash</li></ul><div>Style #</div><div>ACMEX1234</div>${extra}</body></html>`;

/** A listing carries the same kind of data for many products, with the stock of each color and the sizes that are gone. */
const listed = (shortDescription: string, id: number, over: Record<string, unknown> = {}) => ({ colorSin: '1', product: {
  shortDescription, designerName: 'Acme &amp; Sons', gender: 'MENS', productDetailUrl: `/test-acme/vp/v=1/${id}.htm?ref=list`,
  colors: [
    { name: 'INK', inStock: true, colorPrice: { price: '$1,058.50' }, sizeSins: ['s1', 's2'], archivedSizeSins: ['s2'], imagesWithMetadata: [{ src: '/prod/products/acme/test_2-0.jpg' }] },
    { name: 'Chalk', inStock: false, colorPrice: { price: '$40.00' }, sizeSins: ['s1'], archivedSizeSins: [], imagesWithMetadata: [{ src: '/prod/products/acme/chalk_2-0.jpg' }] },
  ],
  sizes: [{ name: 'S', sizeSins: ['s1'] }, { name: '32X34', sizeSins: ['s2'] }], ...over,
} });
export const listing = (currency = 'USD') => {
  const state = { requestContext: { currency, localeOfOrigin: 'en-US' }, list: { totalResults: 6, nextOffset: 100, products: [
    listed('Test Crew Tee', 1500000001), listed('Test "Slub" Henley', 1500000002, { gender: 'UNISEX', sizes: [], colors: [{ name: 'Ink', inStock: true, colorPrice: { price: '$58.00' } }] }),
    listed('Test Polo', 1500000003), listed('Test Other Tee', 1500000004, { gender: 'WOMENS' }), listed('Test Boxer Briefs', 1500000005), listed('Test Tee Elsewhere', 1500000006, { productDetailUrl: 'https://evil.example/vp/v=1/1.htm' }),
  ] } };
  return `<html><script>window.addEventListener('DOMContentLoaded', function() { window.__shopbop_sca_hydrate__=${JSON.stringify(state)}; });</script></html>`;
};
