// Invented products. The structure copies the public product file, the page data and the collection file the shop publishes.
const variant = (id: number, size: string, available: boolean) => ({ id, title: size, option1: size, option2: null, option3: null, sku: `SKU${id}`, available, price: 3800, barcode: `19469880${1000 + id}`, public_title: size });

export const productFile = JSON.stringify({
  id: 1, title: 'Sample Short-Sleeve T-Shirt', handle: 'sample-short-sleeve-t-shirt-123456789-110', vendor: 'CLUB MONACO', type: 'Men-Tees & Tanks',
  description: '<p>A sample tee with a straight fit and a crewneck in 100% cotton.</p>', price: 3800, available: true,
  images: ['//cdn.shopify.com/s/files/1/0000/0000/files/sample_0.jpg?v=1'], featured_image: '//cdn.shopify.com/s/files/1/0000/0000/files/sample_0.jpg?v=1',
  options: [{ name: 'Size', position: 1, values: ['S', 'M', 'L'] }],
  variants: [variant(11, 'S', true), variant(12, 'M', false), variant(13, 'L', true)],
});

export const page = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script><title>Men's Grey Sample Short-Sleeve T-Shirt | Club Monaco US</title>
<script type="application/ld+json">{"@context":"http://schema.org/","@type":"ProductGroup","name":"Sample Short-Sleeve T-Shirt","color":"Grey","url":"https://www.clubmonaco.com/products/sample-short-sleeve-t-shirt-123456789-110","brand":{"@type":"Brand","name":"CLUB MONACO"},"variesBy":["Size"],"hasVariant":[{"@type":"Product","size":"S","name":"Sample - S"}]}</script>
</head><body><h1>Sample Short-Sleeve T-Shirt</h1></body></html>`;

const item = (handle: string, title: string, type: string, tags: string[], sizes: [string, boolean][], fit = '') => ({
  handle, title, product_type: type, vendor: 'CLUB MONACO', tags, body_html: `<p>100% cotton.</p>${fit && `<ul><li>Cut with a person in mind</li><li>${fit}</li><li>Machine wash</li></ul>`}`, images: [{ src: `https://cdn.shopify.com/s/files/${handle}.jpg` }],
  options: [{ name: 'Size' }], variants: sizes.map(([option1, available]) => ({ option1, option2: null, option3: null, price: '98.00', available })),
});
/** Every collection answers with the same invented pieces. The coat has a women's style number, and the linen piece says nowhere what it is. */
export const collectionFile = JSON.stringify({ products: [
  item('sample-tee-795000001-410', 'Sample Tee', 'Men-Tees & Tanks', ['Blue', 'Dark Navy', 'New'], [['S', true], ['M', false]]),
  item('merino-crew-795000002-100', 'Merino Crew', '', ['Black'], [['M', true]], 'Regular fit with a with a 27 1/4" Body Length from High Point Shoulder: based on a M'),
  item('sample-pant-795000003-300', 'Sample Pant', 'Men-Pants', ['New'], [['32/30', true]], 'Slim fit with a 10½&quot; rise, 31” inseam, 13.5" leg opening; based on a size 32'),
  item('sample-blazer-795000004-001', 'Sample Blazer', 'Men-Blazers & Suiting', ['Grey', 'Charcoal'], [['40R', true]], 'Modern fit with a 30" length; based on a size M'),
  item('sample-wrap-coat-295000005-100', 'Sample Wrap Coat', 'Men-Outerwear', ['Black'], [['M', true]]),
  item('ribbed-tank-795000006-100', 'Ribbed Tank', 'Men-Shirts & Tops', ['White'], [['M', true]]),
  item('sample-linen-795000007-100', 'Sample Linen', '', ['White'], [['32', true]]),
] });
