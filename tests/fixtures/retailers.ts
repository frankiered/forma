// Synthetic pages that copy the structure of real retailer pages. Products and numbers are invented.

export const BOT_CHECK = `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="5; URL='/us/?bm-verify=AAQAAA'"></head><body><script>var i=1;</script></body></html>`;

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

export const zaraVariant = (colour: string, size: string, availability = 'InStock', price = '25.9') => ({
  '@type': 'Product', name: `TEST TEE - ${colour} - ${size}`, sku: `1-${colour}-${size}`, color: colour, size,
  offers: { '@type': 'Offer', priceCurrency: 'USD', price, availability: `https://schema.org/${availability}` },
});
export const zaraTable = (unit: 'cm' | 'in') => `
<div class="zrc-size-guide"><h1>Product dimensions</h1><p>Measurements may show slight variations due to the production process. The garment is measured flat</p>
<ul aria-label="unit of measure selector"><li><button aria-current="${unit === 'cm'}" id="size-guide-unit-cm">cm</button></li><li><button aria-current="${unit === 'in'}" id="size-guide-unit-in">in</button></li></ul>
<table class="zrc-measure-size-guide-table"><thead><tr><th><span>Zone</span></th><th>S</th><th>M</th><th>L</th></tr></thead><tbody>
${(unit === 'cm'
    ? [['Chest', 44, 47, 50], ['Front length', 66, 67.5, 69], ['Sleeve length', 19, 20, 21], ['Back width', 42, 43.5, 45], ['Arm circumference', 16, 17, 18]]
    : [['Chest', 17.3, 18.5, 19.7], ['Front length', 26, 26.6, 27.2]]
  ).map((r) => `<tr><th>${r[0]}</th>${r.slice(1).map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}
</tbody></table></div>`;
export const zaraPage = (panel = '') => `<html><head><title>TEST TEE | ZARA United States</title>${ld({
  '@context': 'https://schema.org/', '@type': 'ProductGroup', name: 'TEST TEE', url: 'https://www.zara.com/us/en/test-tee-p01.html', brand: { '@type': 'Brand', name: 'ZARA' },
  description: 'Slim-fit T-shirt crafted from stretch cotton fabric. Round neckline.', image: ['https://static.zara.net/a.jpg'],
  additionalProperty: [{ '@type': 'PropertyValue', propertyID: 'Composition', name: 'OUTER SHELL', value: '94% cotton, 6% elastane' }],
  hasVariant: [zaraVariant('Navy blue', 'S'), zaraVariant('Navy blue', 'M', 'OutOfStock'), zaraVariant('White', 'M')],
})}</head><body><h1>TEST TEE</h1>${panel}</body></html>`;

export const massimoPanel = (size: string, rows: [string, string][], unit = 'cm') => `
<div role="radiogroup" class="size-guide-sizes">${['S', 'M'].map((s) => `<button role="radio" aria-checked="${s === size}" id="${s}"><span> ${s} </span></button>`).join('')}</div>
<button aria-pressed="${unit === 'in'}"> In </button><button aria-pressed="${unit === 'cm'}"> cm </button>
${rows.map(([l, v]) => `<md-grid class="md-grid size-guide-table__row size-guide-table__row--product"><md-grid-item class="size-guide-table__label"><h2>${l}</h2></md-grid-item><md-grid-item><div class="size-guide-table__cell"><span>${v}</span> ${unit}</div></md-grid-item></md-grid>`).join('')}
<p>The contours have been calculated by measuring the garment flat and multiplying each measurement by two.</p>`;
export const massimoPage = (panel = '', button = 'ADD SIZE S TO BAG') => `<html><head>${ld({
  '@context': 'https://schema.org/', '@type': 'ProductGroup', name: '100% cotton test T-shirt', url: 'https://www.massimodutti.com/us/test-l01', brand: { name: 'Massimo Dutti' },
  hasVariant: [
    { '@type': 'Product', color: 'WHITE', size: ['S', 'M'], offers: { priceCurrency: 'USD', price: 55, availability: 'https://schema.org/InStock', eligibleRegion: 'US' } },
    { '@type': 'Product', color: 'NAVY BLUE', size: ['S', 'M'], offers: { priceCurrency: 'USD', price: 55, availability: 'https://schema.org/OutOfStock' } },
  ],
})}</head><body><h1>100% cotton test T-shirt</h1><div class="product-color-name">Colour White</div><button>${button}</button><p>T-shirt made of 100% cotton fabric.</p>${panel}</body></html>`;

export const buckMarkdown = `---
title: "Navy Test Curved Hem Tee"
url: "https://www.buckmason.com/products/navy-test-tee"
canonical_url: "https://www.buckmason.com/products/test-tee"
image: "https://cdn.shopify.com/x.jpg"
page_type: "product_colorway"
color: "navy"
last_updated: "2026-01-02"
---

# Navy Test Curved Hem Tee

## Key facts

- Color: navy
- Price: $44
- Availability: in stock, as of 2026-01-02
- Sizes in stock: S, M
- Fit: Curved Hem
- Fabric: 100% pima cotton

## Fit

Classic fit short sleeve crewneck tee with our signature curved hem.

## Sizes

- S: in stock
- M: in stock
- L: sold out

## Pair it with

- [Oversized Boxy Raglan Jacket](https://www.buckmason.com/products/jacket) — black, $348
`;
export const buckHub = `---
title: "Test Curved Hem Tee"
canonical_url: "https://www.buckmason.com/products/test-tee"
page_type: "product_hub"
---
# Test Curved Hem Tee

## Key facts

- Fit: Curved Hem
- Fabric: 100% pima cotton
- Price: $44
- Sizes offered: S, M

## Colorways

- [Navy Test Curved Hem Tee](https://www.buckmason.com/products/navy-test-tee) — $44, available
- [White Test Curved Hem Tee](https://www.buckmason.com/products/white-test-tee) — $44, sold out
`;
export const buckPageData = JSON.stringify({
  path: '/products/navy-test-tee/',
  result: { data: { product: {
    handle: 'navy-test-tee',
    sizing: {
      title: 'Test sheet',
      sizing_table_garment: '<table><tbody><tr><th>Size</th><th>Chest</th><th>Sleeve Length From Shoulder</th><th>Garment Length</th></tr><tr><th>S</th><td>19 1/2</td><td>7 1/2</td><td>27</td></tr><tr><th>M</th><td>20 1/2</td><td>8</td><td>27 3/4</td></tr><tr><th>XXL</th><td>24</td><td>9 1/2</td><td>30</td></tr></tbody></table>',
      measurement_copy_garment: '<p><strong>Garment dimensions</strong></p><p>Measurements reflect garment dimensions. All units are in inches.</p>',
      sizing_table_body: '<table><tr><th>Size</th><th>Chest</th></tr><tr><th>S</th><td>35-37</td></tr><tr><th>M</th><td>38-40</td></tr></table>',
      measurement_copy_body: '<p>Body measurements in inches.</p>',
    },
  } } },
});
export const buckTees = `# Men's Tees
- [Test Curved Hem Tee](https://www.buckmason.com/products/test-tee) — Our signature curved hem tee.
- [Boxy Heavy Tee](https://www.buckmason.com/products/boxy-heavy-tee) — Our heaviest knit.
- [Elsewhere](https://evil.example/products/x) — Not ours.
`;

export const genericPage = (body: string, product: Record<string, unknown> = {}) => `<html><head><meta property="og:title" content="Plain Tee">${ld({
  '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList' }, {
    '@type': 'Product', name: 'Plain Tee', brand: 'Example Co', description: 'A tee with a straight hem. 100% cotton.', color: 'Navy',
    offers: [{ '@type': 'Offer', priceCurrency: 'USD', price: '39.50', availability: 'InStock' }], ...product,
  }],
})}</head><body>${body}</body></html>`;
