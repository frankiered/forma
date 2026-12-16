// Invented products. The structure copies the public product file the shop publishes.
const sizes = ['XS / 42 (IT-EU)/ 32 (US-UK)', 'S / 44-46 (IT-EU)/ 34-36 (US-UK)', 'M / 48 (IT-EU)/ 38 (US-UK)', 'XXL / 56 (IT-EU)/ 46 (US-UK)'];
const variants = (barcode: (id: number) => string) => sizes.map((s, i) => ({ id: 9000000000 + i * 1000 + 123, title: s, option1: s, option2: null, option3: null, available: i !== 1, price: 6900, barcode: barcode(9000000000 + i * 1000 + 123) }));

const file = (title: string, barcode: (id: number) => string) => JSON.stringify({
  id: 1, title, handle: 'sample-jersey-t-shirt-made-in-italy', vendor: 'Pini Parma', type: 'Knitwear',
  description: '<p>A sample crew-neck tee in jersey.<br>Semi slim-fit<br>50% cotton, 50% modal<br>Round neck<br>Made in Italy</p>',
  price: 6900, available: true, images: ['//cdn.shopify.com/s/files/1/0000/0000/files/sample.webp?v=1'],
  options: [{ name: 'Size', position: 1, values: sizes }], variants: variants(barcode),
});
/** The barcode here is the tail of the variant number, as on the real shop. It identifies nothing. */
export const productFile = file('Navy jersey t-shirt - Made in Italy', (id) => String(id).slice(-8));
export const withEan = file('Navy jersey t-shirt - Made in Italy', () => '8001234567897');
export const untitledColour = file('Jersey t-shirt - Made in Italy', (id) => String(id).slice(-8));

export const page = '<html><head><script>Shopify.country = "FR"; Shopify.currency = {"active":"EUR","rate":"1.0"};</script></head><body><h1>Sample</h1><div id="mm_product_slide_panel_size"><div class="mm-slide-panel-size-content"> </div></div></body></html>';

export const collectionFile = JSON.stringify({
  products: [
    { handle: 'sample-jersey-t-shirt-made-in-italy', title: 'Navy jersey t-shirt - Made in Italy' },
    { handle: 'sample-linen-trousers-made-in-italy', title: 'Sand linen trousers - Made in Italy' },
    { handle: 'sample-knit-tee-made-in-italy', title: 'Dusty blue knitted tee' },
  ],
});
