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

const item = (handle: string, title: string, type: string) => ({ handle, title, product_type: type, variants: [{ available: true }] });
export const collectionFile = JSON.stringify({
  products: [
    item('sample-short-sleeve-t-shirt-123456789-110', 'Sample Short-Sleeve T-Shirt', 'Men-Tees & Tanks'),
    item('sample-crew-sweater-555-100', 'Sample Crew', 'Men-Sweaters'),
    item('sample-pocket-tee-222-410', 'Sample Pocket Tee', 'Men-Tees & Tanks'),
    item('sample-polo-333-410', 'Sample Polo Shirt', 'Men-Shirts & Tops'),
  ],
});
