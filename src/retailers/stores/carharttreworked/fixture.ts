// Invented pieces in the shape of the shop's public files. No real goods and no real numbers.
export const URL_CAR = 'https://reworked.carhartt.com/products/test-duck-jacket_900001_brn';

const listed = (handle: string, title: string, tags: string[], size = 'REG L', state = 'Slightly Worn') => ({
  handle, title, vendor: 'Carhartt', product_type: '900001', tags: ["Men's", 'SM: Best-Sellers', ...tags], body_html: '<p>Built for work. 100% cotton</p>', images: [{ src: 'https://cdn.example/car.jpg' }], options: [{ name: 'Size' }, { name: 'Condition' }],
  variants: [{ option1: size, option2: state, option3: null, price: '70.00', available: true, featured_image: null }],
});
export const jackets = JSON.stringify({ products: [
  listed('test-duck-jacket_900001_brn', 'Test Duck Jacket', ['Outerwear', 'Brown', 'Carhartt Brown']), listed('test-vest-factory-seconds_ir9_blk', 'Test Vest | Factory Seconds', ['Outerwear', 'Black'], 'TALL XL', 'Like New'), listed('test-bib_9_blk', 'Test Insulated Bib Overall', ['Outerwear', 'Black']),
] });
export const pants = JSON.stringify({ products: [
  listed('test-twill-dungaree_1_blk', 'Test Twill Dungaree', ['Bottoms', 'Black'], 'W36-L34'), listed('test-denim-dungaree_2_491', 'Test Double-Front Denim Dungaree', ['Bottoms', 'Blue', 'Erie'], 'W42 L34'), listed('test-five-pocket-jean_3_491', 'Test Five Pocket Jean', ['Bottoms', 'Blue'], 'W32 L30'),
  listed('test-cargo-short_4_des', 'Test 11" Cargo Short', ['Bottoms', 'Desert'], 'W34'), listed('test-bib_5_brn', 'Test Duck Bib Overall', ['Bottoms', 'Brown'], 'W34 L32'), listed('test-waist-overall_6_brn', 'Test Waist Overall', ['Bottoms', 'Brown'], 'W40 L28'),
] });
export const tops = JSON.stringify({ products: [
  listed('test-plaid-shirt_1_bb9', 'Test LS Plaid Shirt', ['Tops', 'Brown', 'Sepia'], 'TLL L'), listed('test-shirt-jac_2_gi5', 'Test Sherpa-Lined Shirt Jac', ['Tops', 'Green'], 'REG MED'), listed('test-crew_3_645', 'Test Crewneck Sweatshirt', ['Tops', 'Red'], 'REG SML'),
] });
export const dataFile = JSON.stringify({
  id: 1, title: 'Test Duck Jacket', handle: 'test-duck-jacket_900001_brn', vendor: 'Carhartt', type: '900001', tags: ["Men's", 'Outerwear', 'Brown', 'Carhartt Brown'], description: '<p>Built for work.</p>', images: ['//cdn.example/car.jpg'], options: [{ name: 'Size' }, { name: 'Condition' }],
  variants: [{ id: 61, option1: 'REG L', option2: 'Slightly Worn', option3: null, price: 7000, available: true }],
});
export const page = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body></body></html>';
