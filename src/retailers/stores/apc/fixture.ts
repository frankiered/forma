// Invented product. The structure copies the public .js file of an A.P.C. Shopify product.
const variant = (id: number, size: string, available: boolean) => ({
  id, title: `ZZA - Dark navy / ${size} / 99E E1`, option1: 'ZZA - Dark navy', option2: size, option3: '99E E1', price: 6500, available, barcode: '', sku: 'TESTX-H99999_ZZA',
});
export const productJs = JSON.stringify({
  id: 1, title: 'Test T-shirt', handle: 'test-t-shirt-cotst-h99999_zza', vendor: 'APC', type: 'T-shirts',
  description: '<p>- Loose fit.\n<br>- Contains 100% cotton from organic farming.</p>',
  images: ['//cdn.shopify.com/s/files/test_01.jpg?v=1'],
  options: [{ name: 'Color', position: 1 }, { name: 'Size', position: 2 }, { name: 'Season', position: 3 }],
  variants: [variant(11, 'S', true), variant(12, 'M', false), variant(13, 'L', true)],
});
export const pageHtml = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script><title>Test T-shirt</title></head><body><main>No size table here.</main></body></html>';

const piece = (handle: string, title: string, type: string, colour: string, tag = 'Gender:Male') => ({
  handle, title, product_type: type, vendor: 'APC', tags: [tag, 'Season:99E'], body_html: '<p>- Loose fit.<br>- Contains 100% cotton.</p>', images: [{ src: `https://cdn.shopify.com/s/files/${handle}.jpg` }],
  options: [{ name: 'Color' }, { name: 'Size' }, { name: 'Season' }],
  variants: [['S', true], ['M', false]].map(([option2, available]) => ({ option1: colour, option2, option3: '99E E1', price: '95.00', available })),
});
/** Every collection answers with the same invented pieces. The sweater is named after a jacket, and one tee is for women. */
export const collection = JSON.stringify({ products: [
  piece('test-tee-h1_zza', 'Test T-shirt', 'T-shirts', 'ZZA - Dark navy'), piece('test-polo-h2_zzb', 'Test polo shirt', 'T-shirts', 'ZZB - White'),
  piece('test-trucker-sweater-h3_zzc', 'Test Trucker Sweater', 'Knitwear', 'ZZC - Khaki green'), piece('test-overshirt-h4_zzd', 'Test Overshirt', 'Jackets', 'ZZD - Black'),
  piece('test-tee-f5_zze', 'Test T-shirt', 'T-shirts', 'ZZE - Pink', 'Gender:Female'),
] });
