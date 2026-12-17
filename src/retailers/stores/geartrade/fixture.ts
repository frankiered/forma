// Invented pieces in the shape of the shop's public files. No real goods and no real numbers.
export const URL_GT = 'https://www.geartrade.com/products/test-ridge-rain-jacket-mens-1000001';

const listed = (handle: string, title: string, type: string, o: { tags?: string[]; size?: string; state?: string; available?: boolean; body?: string } = {}) => ({
  handle, title, vendor: 'geartrade', product_type: type, tags: ['Brand:test-ridge', 'clothing', 'mens-clothing', ...(o.tags ?? ['Mens'])],
  body_html: o.body ?? `<p>A light piece for wet days. PRODUCT CONDITION This UnNew ${title} is in ${o.state ?? 'Good'} condition. TECH SPECS Material: 100% nylon</p>`,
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
/** The real order of a page: an advertisement, the state, what is wrong with the piece, and a list of facts. */
const longBody = (title: string, faults: string[], facts: string[]) => `<p>${'Words of an advertisement about mornings on a ridge. '.repeat(14)}<br>  <br><strong>PRODUCT CONDITION</strong> <br>  <br><span>This UnNew </span><span>${title} </span> is in <span>Good</span> condition.  <br>  <br><span>Products in Good condition have been well loved.</span>  <span class="wearText"><br> <br>With this item, the following damages were observed: </span></p>
<ul>${faults.map((x) => `<li>${x}</li>`).join('\n')}</ul><br style="display: none;"><p><strong>TECH SPECS</strong></p>\n<ul class="spec-list">\n${['Brand: Test Ridge', `Model: ${title}`, ...facts].map((x) => `<li>${x}</li>`).join('\n')}\n</ul>`;
export const tees = JSON.stringify({ products: [
  listed('test-ridge-tee-mens-11', "Test Ridge Tee - Men's", "Men's T-Shirts - Short Sleeve", { size: 'L', body: longBody("Test Ridge Tee - Men's", ['Light pilling'], ['100% cotton', 'Relaxed fit', 'Short sleeve', '21 inch Mesurement Pit to Pit', 'Center Back Length: 28 1/4" (size L)']) }),
  listed('test-ridge-other-tee-mens-12', "Test Ridge Other Tee - Men's", "Men's T-Shirts - Short Sleeve", { size: 'S', body: longBody("Test Ridge Other Tee - Men's", ['-Age'], ['100% cotton', 'Center Back Length: 28 1/4" (size M)']) }),
] });
export const shorts = JSON.stringify({ products: [
  listed('test-ridge-short-mens-13', "Test Ridge Trail Shorts - Men's", "Men's Hiking Shorts", { size: 'see tech specs', body: longBody("Test Ridge Trail Shorts - Men's", ['No sizing information'], ['Inseam: 9"', 'Size: Estimated to be a 36']) }),
  listed('test-ridge-short-mens-14', "Test Ridge 7 Inch Shorts - Men's", "Men's Hiking Shorts", { size: 'M', body: longBody("Test Ridge 7 Inch Shorts - Men's", ['-Wear'], ['Slim fit', 'Inseam: 5, 7, 9in']) }),
] });
export const pants = JSON.stringify({ products: [listed('test-ridge-tour-pant-mens-8', "Test Ridge Tour Pant - Men's", "Men's Casual Pants", { size: '32" x  30"' }), listed('test-ridge-odd-pant-mens-9', "Test Ridge Odd Pant - Men's", "Men's Casual Pants", { size: 'see tech specs' }), listed('test-ridge-jeans-10', "Test Ridge Jeans - Men's", "Men's Casual Pants")] });

export const dataFile = JSON.stringify({
  id: 1, title: "Test Ridge Rain Jacket - Men's", handle: 'test-ridge-rain-jacket-mens-1000001', vendor: 'geartrade', type: "Men's Rain Jackets", tags: ['Brand:test-ridge', 'Mens'],
  description: "<p>PRODUCT CONDITION This UnNew Test Ridge Rain Jacket - Men's is in Good condition.</p>", images: ['//cdn.example/gt.webp'], options: [{ name: 'Size' }, { name: 'Color' }],
  variants: [{ id: 31, option1: 'Estimated L', option2: 'Blue', option3: null, price: 6500, available: true }],
});
export const page = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body></body></html>';
