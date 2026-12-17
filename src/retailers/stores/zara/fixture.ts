// Invented page that copies the structure of a Zara product page. Nothing here is real.
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const variant = (colour: string, size: string, availability = 'InStock') => ({
  '@type': 'Product', name: `DEMO KNIT TEE - ${colour} - ${size}`, sku: `9-${colour}-${size}`, color: colour, size,
  offers: { '@type': 'Offer', priceCurrency: 'USD', price: '29.9', availability: `https://schema.org/${availability}` },
});
export const zaraGuide = (unit: 'cm' | 'in' = 'cm') => `
<div class="zrc-size-guide"><h1>Product dimensions</h1><p>The garment is measured flat</p>
<button aria-current="${unit === 'cm'}" id="size-guide-unit-cm">cm</button><button aria-current="${unit === 'in'}" id="size-guide-unit-in">in</button>
<table class="zrc-measure-size-guide-table"><thead><tr><th>Zone</th><th>S</th><th>M</th></tr></thead><tbody>
${(unit === 'cm' ? [['Chest', 46, 49], ['Front length', 65, 67]] : [['Chest', 18.1, 19.3], ['Front length', 25.6, 26.4]]).map((r) => `<tr><th>${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}
</tbody></table></div>`;
export const zaraFixture = (guide = '') => `<html><head>${ld({
  '@type': 'ProductGroup', name: 'DEMO KNIT TEE', url: 'https://www.zara.com/us/en/demo-knit-tee-p99.html', brand: { name: 'ZARA' },
  description: 'Regular fit T-shirt made of cotton. Round neck.', image: ['https://static.zara.net/demo.jpg'],
  hasVariant: [variant('Ecru', 'S'), variant('Ecru', 'M', 'OutOfStock'), variant('Black', 'M')],
})}</head><body><h1>DEMO KNIT TEE</h1>${guide}</body></html>`;

/** One tile of a section, as the page loads it. Each color is a tile of its own, and the prices are in cents. */
export const zaraTile = (name: string, colour: string, { id = '01234567', price = 2990, others = [] as string[], availability = 'in_stock', kind = 'Wear', section = 'MAN' } = {}) => ({
  id: 1, type: 'Product', kind, name, description: '', price, sectionName: section, familyName: 'CAMISETA', availability,
  seo: { keyword: name.toLowerCase().replace(/\W+/g, '-'), seoProductId: id },
  detail: { colors: [{ id: '800', name: colour, price, availability, pdpMedia: { type: 'image', url: 'https://static.zara.net/assets/model.jpg?ts=1&w={width}' }, xmedia: [{ type: 'image', kind: 'full', url: 'https://static.zara.net/assets/model.jpg' }, { type: 'image', kind: 'plain', url: `https://static.zara.net/assets/${id}-${colour.toLowerCase()}/e1.jpg?ts=1&w={width}` }] }] },
  availableColors: [colour, ...others].map((c) => ({ colorName: c, hexColor: '#000000' })),
});
export const zaraSection = (tiles: unknown[], { currency = 'USD', url = 'https://www.zara.com/us/en/man-tshirts-l855.html' } = {}) => ({
  url, html: `<html><script>window.zara = {"store":{"countryCode":"US","currencyCode":"${currency}","currencyDecimals":-2}}</script></html>`,
  answers: [{ url: 'https://www.zara.com/us/en/category/1/products?ajax=true', text: JSON.stringify({ productGroups: [{ type: 'main', elements: [{ id: 'a', commercialComponents: tiles }, { id: 'b' }] }] }) }],
});
