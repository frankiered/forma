// Invented product that copies the structure of the shop's public product file and size guide.
export const file = JSON.stringify({
  title: 'The Sample Organic Crew | Chalk', handle: 'sample-organic-crew-chalk', vendor: 'Everlane', type: 'Knit Tops', tags: ['category: knit tops', 'subcategory: tees and tanks', 'male'],
  description: '<p>Made with 100% OCS-certified organic cotton. Straight hem.</p>',
  images: ['//cdn.shopify.com/s/files/sample-1.jpg'], options: [{ name: 'Size', position: 1, values: ['S', 'M', 'L'] }],
  variants: [
    { id: 101, option1: 'S', price: 3400, available: true, barcode: '0-00001-00001-1,0-00001-00002-2' },
    { id: 102, option1: 'M', price: 3400, available: false, barcode: null },
    { id: 103, option1: 'L', price: 3400, available: true, barcode: '' },
  ],
});
const table = (kind: string, head: string[], inches: string[][], cm: string[][]) =>
  `<table data-table="${kind}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` +
  [['inches', inches], ['centimeters', cm]].map(([unit, rows]) => `<tbody data-measurements="${unit as string}">${(rows as string[][]).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>`).join('') + '</table>';
export const page = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body><h1>The Sample Organic Crew</h1><h3>Size Guide</h3>
${table('size-guide', ['US Alpha Size', 'Chest', 'Neck'], [['S', ' 35 - 37"', ' 14.5"'], ['M', ' 38 - 40"', ' 15"'], ['L', ' 41 - 43"', ' 15.5"']], [['S', '88.9 - 94.0', '36.8'], ['M', '96.5 - 101.6', '38.1'], ['L', '104.1 - 109.2', '39.4']])}
${table('garment', ['POINT OF MEASURE', 'Garment: Length', 'Garment: Chest'], [['S', ' 27 3/4"', ' 38"'], ['M', ' 28 1/2"', ' 41"'], ['L', ' 29 1/4"', ' 44"']], [['S', '70.5', '96.5'], ['M', '72.4', '104.1'], ['L', '74.3', '111.8']])}
</body></html>`;
/** The garment table of a pair of trousers with two fits side by side, and that of a shirt whose sleeve starts at the center back. */
export const chinoPage = `<html><body>${table('garment', ['SLIM FIT', 'Garment: Waist', 'Garment: Leg Opening', '//', 'ATHLETIC FIT', 'Garment: Waist', 'Garment: Leg Opening', 'Garment: Inseam SHORT', 'Garment: Inseam TALL'], [['31', '33"', '13 1/2"', '"', '30"', '32"', '14"', '30"', '34"'], ['32', '34"', '13 3/4"', '"', '31"', '33"', '14 1/4"', '30"', '34"']], [])}</body></html>`;
export const shirtPage = `<html><body>${table('garment', ['Measurements', 'Body Length', 'Garment: Across Shoulder', 'Chest Circumference', 'Bottom Opening Circumference', 'Sleeve Length', 'Sleeve Opening Circumference'], [['M', '29"', '18"', '44"', '42"', '34"', '9"']], [])}</body></html>`;

const piece = (handle: string, title: string, type: string, tags: string[], options: string[], variants: [string, string | null, boolean][]) => ({
  handle, title, product_type: type, vendor: 'Everlane', tags, body_html: '<p>Invented. 100% cotton.</p>', images: [{ src: `https://cdn.shopify.com/s/files/${handle}.jpg` }],
  options: options.map((name) => ({ name })), variants: variants.map(([option1, option2, available]) => ({ option1, option2, option3: null, price: '40.00', available })),
});
/** Every collection answers with the same invented pieces. Titles carry the color among a line and a fit, and one color is named after a coat. */
export const collection = JSON.stringify({ products: [
  piece('sample-crew-navy', 'The Sample Crew | Uniform | Deep Navy | Slim', 'Knit Tops', ['male', 'subcategory: tees and tanks'], ['Size'], [['S', null, true], ['M', null, false]]),
  piece('archive-crew-white', 'Archive Sample Crew | White', 'Knit Tops', ['male', 'Style SKU: M-T-0001'], ['Size'], [['M', null, true]]),
  piece('sample-tank-white', 'The Sample Tank | White', 'Knit Tops', ['male', 'subcategory: tees and tanks'], ['Size'], [['M', null, true]]),
  piece('sample-terry-black', 'The Sample Terry | Black', 'Knit Tops', ['male', 'subcategory: sweatshirts'], ['Size'], [['M', null, true]]),
  piece('sample-chino-khaki', 'The Sample Chino | Trench Coat Khaki | 30"', 'Bottoms', ['male', 'subcategory: pants'], ['Waist', 'Length'], [['32', '30', true]]),
  piece('sample-jean-rinse', 'The Sample Fit | Indigo Rinse', 'Denim', ['male', 'subcategory: pants'], ['Waist', 'Length'], [['32', '32', true]]),
  piece('sample-overshirt-olive', 'The Sample Overshirt | Olive', 'Outerwear', ['male', 'subcategory: casual ow'], ['Size'], [['M', null, true]]),
  piece('womens-tee-white', 'The Sample Box-Cut Tee | White', 'Knit Tops', ['female', 'subcategory: tees and tanks'], ['Size'], [['M', null, true]]),
] });
