// Invented pieces in the shape of the shop's public files. No real goods and no real numbers.
export const URL_GT = 'https://www.geartrade.com/products/test-ridge-rain-jacket-mens-1000001';

const listed = (handle: string, title: string, type: string, o: { tags?: string[]; size?: string; state?: string; available?: boolean } = {}) => ({
  handle, title, vendor: 'geartrade', product_type: type, tags: ['Brand:test-ridge', 'clothing', 'mens-clothing', ...(o.tags ?? ['Mens'])],
  body_html: `<p>A light piece for wet days. PRODUCT CONDITION This UnNew ${title} is in ${o.state ?? 'Good'} condition. TECH SPECS Material: 100% nylon</p>`,
  images: [{ src: 'https://cdn.example/gt.webp' }], options: [{ name: 'Size' }, { name: 'Color' }],
  variants: [{ option1: o.size ?? 'Estimated L', option2: 'Blue', option3: null, price: '65.00', available: o.available ?? true, featured_image: null }],
});
export const jackets = JSON.stringify({ products: [
  listed('test-ridge-rain-jacket-mens-1000001', "Test Ridge Rain Jacket - Men's", "Men's Rain Jackets"),
  listed('test-ridge-zip-hoodie-mens-2', "Test Ridge Zip Hoodie - Men's", "Men's Hoodies"),
  listed('test-ridge-suit-mens-3', "Test Ridge Snow Suit - Men's", "Men's One-piece Snow Suits"),
  listed('test-ridge-vest-4', "Test Ridge Vest - Women's", "Men's Vests"),
  listed('test-ridge-shell-5', 'Test Ridge Shell', "Men's Technical Shells", { tags: ['Womens'] }),
  listed('test-ridge-parka-mens-6', "Test Ridge Parka - Men's", "Men's Down Jackets", { state: 'UnNew With Tags' }),
  listed('test-ridge-sample-mens-7', "Test Ridge Anorak - Men's", "Men's Windshirts and Jackets", { state: 'Sample' }),
] });
export const pants = JSON.stringify({ products: [listed('test-ridge-tour-pant-mens-8', "Test Ridge Tour Pant - Men's", "Men's Casual Pants", { size: '32" x  30"' }), listed('test-ridge-odd-pant-mens-9', "Test Ridge Odd Pant - Men's", "Men's Casual Pants", { size: 'see tech specs' }), listed('test-ridge-jeans-10', "Test Ridge Jeans - Men's", "Men's Casual Pants")] });

export const dataFile = JSON.stringify({
  id: 1, title: "Test Ridge Rain Jacket - Men's", handle: 'test-ridge-rain-jacket-mens-1000001', vendor: 'geartrade', type: "Men's Rain Jackets", tags: ['Brand:test-ridge', 'Mens'],
  description: "<p>PRODUCT CONDITION This UnNew Test Ridge Rain Jacket - Men's is in Good condition.</p>", images: ['//cdn.example/gt.webp'], options: [{ name: 'Size' }, { name: 'Color' }],
  variants: [{ id: 31, option1: 'Estimated L', option2: 'Blue', option3: null, price: 6500, available: true }],
});
export const page = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body></body></html>';
