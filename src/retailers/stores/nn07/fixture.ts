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


const card = (slug: string, name: string, what: string, about: string, price: string, colour = '', badge = '') => `<article class="s-1"><a aria-label="Go to ${name} product page" href="/en/us/${slug}"><svg><path d="M0 0"></path></svg>
<img alt="Product image 1 for ${name}" src="https://images.example.net/${slug}.jpg?w=400"></a>${badge ? `<p class="b">${badge}</p>` : ''}<p class="n">${name}</p><p class="w">${what}</p><div>${price}</div>
<div><p class="d">${about}</p>${colour ? `<img alt="Color: ${colour} #999" src="https://images.example.net/swatch.jpg">` : ''}<p>+<!-- -->3</p></div></article>`;
const usd = (n: string) => `<span class="p">${n}&nbsp;USD</span>`;
/** The overshirt section, which holds blazers too. */
export const overshirts = `<html><body>${card('test-overshirt-1-dark-army', 'Test', 'Boxy wool overshirt', 'Overshirt in 100% wool.', usd('350'), 'Dark army')}${card('sample-2-black', 'Sample', 'Goat suede overshirt', 'Heavy suede.', usd('1&nbsp;090') + usd('1&nbsp;450'), '', 'Soon Back In Stock')}${card('blaze-3-navy', 'Blaze', 'Double breasted wool blazer', 'A blazer.', usd('785'), 'Navy')}</body></html>`;
