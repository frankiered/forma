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
