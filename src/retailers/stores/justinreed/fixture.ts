// Invented pieces in the shape of the shop's public files. No real goods and no real numbers.
export const URL_JR = 'https://justinreed.com/products/test-house-nylon-bomber-123';

const body = (measures: string) => `<div class="product-description rte"><p><strong>Color</strong><span>: Navy<br></span><strong>Fabric: </strong>100% Cotton<br><strong>Measurements:</strong><br><span>${measures}</span></p></div>`;
const listed = (handle: string, title: string, type: string, o: { tags?: string[]; size?: string; available?: boolean; body?: string; vendor?: string; more?: string[] } = {}) => ({
  handle, title, vendor: o.vendor ?? 'Test House', product_type: type, body_html: o.body ?? body('Pit-to-pit: 24"<br>Top-to-bottom: 28"'), tags: ['12/11/2026', 'New Arrivals', 'Test House', ...(o.tags ?? ['Men'])],
  images: [{ src: 'https://cdn.example/jr.jpg' }], options: [{ name: 'Size' }, { name: 'Color' }], variants: [o.size ?? '50', ...(o.more ?? [])].map((option1) => ({ option1, option2: 'Blue', option3: null, price: '950.00', available: o.available ?? true, featured_image: null })),
});
export const pants = JSON.stringify({ products: [
  listed('test-several-pants', 'Track Pants', 'Pants', { size: 'S', more: ['XL'], body: body('Small:<br>Waist: 14"<br>Inseam: 29"<br>Extra-Large:<br>Waist: 18"<br>Inseam: 31"') }),
  listed('test-no-tag-pants', 'Carhartt Work Pants', 'Pants', { vendor: 'Vintage', size: 'NST', body: body('Waist: 17"<br>Rise: 11"<br>*No size tag, please refer to measurements*') }),
] });
export const jackets = JSON.stringify({ products: [
  listed('test-house-nylon-bomber-123', 'Nylon Bomber', 'Jackets'), listed('test-dress-coat', 'Coat Dress', 'Dresses'), listed('test-womens-jacket', 'Cropped Jacket', 'Jackets', { tags: ['Women'] }),
  listed('test-sold-jacket', 'Sold Jacket', 'Coats', { available: false }), listed('test-cotton-vest', 'Padded Vest', 'Vests', { size: 'xl' }),
] });
export const shirts = JSON.stringify({ products: [
  listed('test-childs-shirt', 'Small Silk Shirt', 'Shirts', { size: '6Y' }), listed('test-silk-shirt', 'Silk Shirt', 'Shirts'), listed('test-knit-polo', 'Zip Polo', 'Shirts'), listed('test-tee', 'Logo T-Shirt', 'T-Shirts'),
] });

const dataOf = (type: string, title: string, measures: string) => JSON.stringify({
  id: 1, title, handle: 'test-house-nylon-bomber-123', vendor: 'Test House', type, tags: ['Men', 'Test House'], description: body(measures), images: ['//cdn.example/jr.jpg'], options: [{ name: 'Size' }, { name: 'Color' }],
  variants: [{ id: 21, option1: '50', option2: 'Blue', option3: null, price: 95000, available: true }],
});
export const jacketFile = dataOf('Jackets', 'Nylon Bomber', 'Pit-to-pit: 24"<br>Top-to-bottom: 28"<br>Shoulder-to-shoulder: 19"<br>Sleeve outseam: 25"');
export const pantsFile = dataOf('Pants', 'Cargo Pants', 'Waist: 16"<br>Rise: 11"<br>Inseam: 30"<br>Leg opening: 8"');
export const page = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body></body></html>';
