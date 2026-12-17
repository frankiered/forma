// Invented product shaped like the shop's public product file and page. Not a copy of a real page.
export const URL_ALO = 'https://www.aloyoga.com/products/m9999x-sample-crewneck-tee-black';

export const dataFile = JSON.stringify({
  id: 1, title: 'Sample Crewneck Tee - Black', handle: 'm9999x-sample-crewneck-tee-black', vendor: 'Alo Yoga', type: 'Men:Tops:Short Sleeves',
  description: '<p>An invented relaxed tee for testing.</p>', images: ['//cdn.example/a.jpg', 'https://www.aloyoga.com/cdn/shop/files/a.jpg'],
  options: [{ name: 'Color' }, { name: 'Size' }],
  variants: [
    { id: 11, option1: 'Black', option2: 'S', price: 7800, available: true, barcode: '000000000017' },
    { id: 12, option1: 'Black', option2: 'M', price: 7800, available: false, barcode: '' },
    { id: 13, option1: 'Black', option2: 'L', price: 7800, available: true, barcode: null },
  ],
});

export const page = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body><h1>Sample Crewneck Tee</h1><script>var theme = {
  attribs: {"fabrication":"Soft invented jersey\\n90% Polyester, 10% Elastane\\nMachine wash cold.","fit":"True to size, relaxed fit"},
};</script>
<script type="application/ld+json">{"@type":"Product","review":[{"reviewBody":"Mine is 100% cotton feeling"}]}</script></body></html>`;

const piece = (handle: string, title: string, type: string, colour: string, sizes: [string, boolean][], price = '78.00') => ({
  handle, title, product_type: type, vendor: 'Alo Yoga', body_html: '<p>An invented piece.</p>', images: [{ src: `https://cdn.shopify.com/s/files/${handle}.jpg` }],
  options: [{ name: 'Color' }, { name: 'Size' }], variants: sizes.map(([option2, available]) => ({ option1: colour, option2, option3: null, price, available })),
});
/** One list with a tee that is not called one, a shirt, a tank, a hooded top and two pieces for women. */
export const shortSleeves = JSON.stringify({ products: [
  piece('m1-sample-crewneck-black', 'Sample Crewneck - Black', 'Men:Tops:Short Sleeves', 'Black', [['S', true], ['M', false]]),
  piece('m2-sample-crewneck-navy', 'Sample Crewneck Short Sleeve - Navy', 'Men:Tops:Short Sleeves', 'Navy', [['M MEN/L WOMEN', true]], '68.00'),
  piece('m3-sample-button-down-white', 'Sample Button Down Shirt - White', 'Men:Tops:Short Sleeves', 'White', [['M', true]]),
  piece('m4-sample-tank-black', 'Sample Muscle Tank - Black', 'Men:Tops:Tanks', 'Black', [['M', true]]),
  piece('m5-sample-hood-black', 'Sample Runner With Hood - Black', 'Men:Tops:Long Sleeves', 'Black', [['M', true]]),
  piece('w1-sample-tee-black', 'Sample Tee - Black', 'Women:Tops:Short Sleeves', 'Black', [['M', true]]),
  piece('w2-sample-baby-tee', 'Sample Baby Tee - Ivory', 'Tops', 'Ivory', [['M', true]]),
] });
