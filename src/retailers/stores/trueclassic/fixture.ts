// Invented products that copy the structure of the shop's public product file and size tiles.
const variants = (price: number) => [
  { id: 201, option1: 'M', option2: 'Regular', price, available: true, barcode: null },
  { id: 202, option1: 'M', option2: 'Tall', price, available: false, barcode: null },
  { id: 203, option1: 'L', option2: 'Tall', price, available: true, barcode: null },
];
const options = [{ name: 'Size', position: 1, values: ['M', 'L'] }, { name: 'Length', position: 2, values: ['Regular', 'Tall'] }];
export const single = JSON.stringify({
  title: 'Sample Classic Crew Neck', handle: 'sample-crew-neck-tee', vendor: 'True Classic', type: 'Short Sleeve Crew', description: '<p>Premium fitted crew neck t-shirt</p><p>60% combed ringspun cotton/40% polyester jersey</p>',
  images: ['//cdn.shopify.com/s/files/sample-1.jpg'], options, variants: variants(3999),
});
export const pack = JSON.stringify({
  title: 'Sample Crew Neck 6-Pack', handle: 'sample-6-pack', vendor: 'True Classic', type: 'Short Sleeve Crew', description: '<p>Premium fitted crew neck t-shirt</p><p>Colors Included in Pack: Black, Navy</p>',
  images: ['//cdn.shopify.com/s/files/sample-2.jpg'], options, variants: variants(9999),
});
/** The size tiles recommend a size from body weight and height. There is no chest or garment number. */
export const page = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body><size-chart-modal-tiles><div data-unit-system="lb"><div class="size-chart-modal-tiles__card"><div class="size-chart-modal-tiles__card-size">M</div><div class="size-chart-modal-tiles__card-label">Weight</div><div class="size-chart-modal-tiles__card-value">151–185<span>lbs</span></div></div><div class="size-chart-modal-tiles__height-value">Fits up to 6'3".</div></div></size-chart-modal-tiles></body></html>`;
const listed = (handle: string, title: string, type: string, names: string[], rows: string[][]) => ({
  handle, title, vendor: 'True Classic', product_type: type, body_html: '<p>60% cotton, 40% polyester</p>', images: [{ src: 'https://cdn.shopify.com/s/files/l.jpg' }], options: names.map((name) => ({ name })),
  variants: rows.map(([option1, option2], i) => ({ option1, option2, price: '29.99', available: i === 0 })),
});
/** Invented products in the shape of the shop's collection file. The first one is there twice, as in the real one's overlapping collections. */
export const collection = JSON.stringify({ products: [
  listed('navy-sample-crew', 'Heather Navy Classic Crew Neck', 'Short Sleeve Crew', ['Size'], [['M'], ['2XL']]), listed('navy-sample-crew', 'Heather Navy Classic Crew Neck', 'Short Sleeve Crew', ['Size'], [['M'], ['2XL']]),
  listed('sample-3-pack', 'Classic Crew Neck 3-Pack', 'Short Sleeve Crew', ['Size'], [['M']]), listed('sample-knit-shirt', 'Black Short Sleeve Comfort Knit Shirt', 'Short Sleeve Shirts', ['Size'], [['M']]),
  listed('sample-chino', 'Khaki Slim Chino Pants 2.0', 'Chino Pants', ['Waist', 'Length'], [['32', '30L'], ['32', '32L']]), listed('sample-shorts', '7" Tan 2-in-1 Training Shorts', 'Active Shorts', ['Size'], [['M']]),
] });
