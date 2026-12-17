// Invented pieces in the shape of the shop's public files. No real goods and no real numbers.
export const URL_LEVI = 'https://secondhand.levi.com/products/999-test-fit-mens-jeans_999990001_river-stone';

type Row = [option: string, state: string, price: string, available?: boolean];
const listed = (handle: string, title: string, tags: string[], rows: Row[]) => ({
  handle, title, vendor: "Levi's", product_type: '999990001', tags, body_html: '<p>A straight leg. 100% cotton</p>', images: [{ src: 'https://cdn.example/levi.jpg' }], options: [{ name: 'Size' }, { name: 'Condition' }],
  variants: rows.map(([option1, option2, price, available = true]) => ({ option1, option2, option3: null, price, available, featured_image: null })),
});
export const jeans = JSON.stringify({ products: [
  listed('999-test-fit-mens-jeans_999990001_river-stone', "999® Test Fit Men's Jeans", ['Jeans', 'Men', 'Dark Wash', 'River Stone', 'sm:aged-inventory'], [['31  30', 'Lightly Worn', '50.00'], ['31  30', 'Aged & Distressed', '38.00'], ['34  32', 'Mint', '60.00'], ['36  32', 'Mint', '60.00', false]]),
  listed('test-womens-jeans_2_original', "Test Women's Jeans", ['Jeans', 'Women', 'Blue', 'Original'], [['25W', 'Mint', '40.00']]),
  listed('999-test_3_original', '999 Test', ['Jeans', 'Men', 'Women', 'Blue', 'Original'], [['32  32', 'Mint', '40.00']]),
  listed('test-rt-overall_4_blue', 'Test RT Overall', ['Jeans', 'Men', 'Blue'], [['M', 'Mint', '40.00']]),
  listed('test-sold-mens-jeans_5_black', "Test Sold Men's Jeans", ['Jeans', 'Men', 'Black'], [['32  32', 'Mint', '40.00', false]]),
] });
export const shorts = JSON.stringify({ products: [listed('999-test-mens-shorts_6_original', "999 Test Men's Shorts", ['Shorts', 'Men', 'Blue', 'Original'], [['29  9', 'Mint', '30.00'], ['33W', 'Mint', '30.00']])] });

export const dataFile = JSON.stringify({
  id: 1, title: "999® Test Fit Men's Jeans", handle: '999-test-fit-mens-jeans_999990001_river-stone', vendor: "Levi's", type: '999990001', tags: ['Jeans', 'Men', 'Dark Wash', 'River Stone'], description: '<p>A straight leg. Waist 30 in. 100% cotton</p>', images: ['//cdn.example/levi.jpg'],
  options: [{ name: 'Size' }, { name: 'Condition' }],
  variants: [{ id: 51, option1: '31  30', option2: 'Lightly Worn', option3: null, price: 5000, available: true }, { id: 52, option1: '31  30', option2: 'Aged & Distressed', option3: null, price: 3800, available: true }, { id: 53, option1: '34  32', option2: 'Mint', option3: null, price: 6000, available: false }],
});
export const page = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body></body></html>';
