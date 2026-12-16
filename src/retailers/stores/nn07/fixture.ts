// Invented product. It copies the structure of the shop's page (schema.org data plus the page state), not its numbers.
export const URL_NN = 'https://www.nn07.com/en/us/test-tee-9999-black';

const offer = (size: string, stock: string, colour = 'Black #999', url = URL_NN) => ({
  '@type': 'Product', name: `Test Tee 9999 - ${colour} - ${size}`, color: colour, size, sku: `99900${colour.length}${size.charCodeAt(0)}`,
  image: ['https://images-cdn.example/test-1.jpg'], gtin13: '5700000000001',
  offers: { '@type': 'Offer', url, price: 110, priceCurrency: 'USD', availability: `https://schema.org/${stock}` },
});
const variants = [offer('S', 'InStock'), offer('M', 'OutOfStock'), offer('L', 'InStock')];
// The product group also lists the other color, which has its own page.
const navy = [offer('S', 'InStock', 'Navy Blue #200', 'https://www.nn07.com/en/us/test-tee-9999-navy-blue')];

const chart = [
  { key: '½ Chest Width', data: [{ key: 'S', value: '50.0 / 19.7' }, { key: 'M', value: '52.0 / 20.5' }, { key: 'L', value: '54.0 / 21.3' }] },
  { key: 'Center Back length', data: [{ key: 'S', value: '69.0 / 27.2' }, { key: 'M', value: '70.0 / 27.6' }, { key: 'L', value: '71.0 / 28.0' }] },
  { key: 'Sleeve Length', data: [{ key: 'S', value: '66.0 / 26.0' }, { key: 'M', value: '67.0 / 26.4' }, { key: 'L', value: '68.0 / 26.8' }] },
];
const product = (skus: string[], measurementChart: unknown) => ({
  name: 'Test Tee 9999', type: 'product', variations: skus.map((sku) => ({ sku })),
  customAttributes: {
    saFitDetails: 'Regular fit\nSoft hand feel\nStyle number 1999999999', saMaterialDetails: '50% Cotton\n50% TENCEL™ Modal ',
    saProductType: { displayText: 'Tee', internalName: 'tee' }, saSizeguide: { description: 'A) 1/2 Chest Width - Measure the chest under the armpit. For around chest circumference, double the chest value of our chart.' },
  },
  measurementChart,
});

export const page = (other = false) => {
  const own = product(variants.map((v) => v.sku), chart);
  const related = product(['000'], [{ key: '½ Chest Width', data: [{ key: 'S', value: '10.0 / 3.9' }] }]);
  const state = JSON.stringify({ page: { data: other ? related : own }, ecommerce: { products: { products: [related] } } });
  return `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"ProductGroup","name":"Test Tee 9999","hasVariant":${JSON.stringify([...variants, ...navy])}}</script></head>
<body><script>window.__INITIAL_STATE__=${state};</script></body></html>`;
};

export const sitemap = '<urlset><url><loc>https://www.nn07.com/en/us/test-tee-9999-black</loc></url></urlset>';
