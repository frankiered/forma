// Invented pieces in the shape of the shop's public files. No real goods and no real numbers.
export const URL_INA = 'https://inanyc.com/products/1000-1';

const body = (rating: string, size: string, colour = 'olive', about = 'Test piece') => `${about}\n\n<p>This item can be found at our Test st. location</p><p>Condition Rating: ${rating}</p><p>Size: ${size}${colour ? `<br>Color: ${colour}<br>Fabric: wool` : ''}<br>1000-1 10102531</p><p>----------------------------------------</p>
<p>ALL SALES ARE FINAL</p><p>Condition Rating<br>All of our online products are given a rating number.</p><ul><li>1 Brand new, with or without tags. Like new condition.</li><li>2 Gently worn one to two times, excellent overall condition.</li><li>5 Worn and loved</li></ul>`;
const listed = (handle: string, title: string, tags: string[], o: { rating?: string; size?: string; option?: string; written?: string; colour?: string; about?: string; available?: boolean } = {}) => ({
  handle, title, vendor: 'Test Atelier', product_type: '', tags: ['$200-$300', 'green', 'Test Atelier', ...tags], body_html: body(o.rating ?? '2', o.written ?? o.size ?? 'L', o.colour, o.about), images: [{ src: 'https://cdn.example/ina.png' }],
  options: [{ name: o.option ?? 'Size' }], variants: [{ option1: o.size ?? 'L', option2: null, option3: null, price: '300.00', available: o.available ?? true, featured_image: null }],
});
const outerwear = "men's jackets + outerwear";
const tops = "men's shirts + sweaters";
/** One collection holds every garment for men. */
export const men = JSON.stringify({ products: [
  listed('1000-1', 'Test Atelier Olive Jacket', [outerwear]), listed('1000-2', "Men's Test Atelier Wool Coat", [outerwear], { option: 'SizeM', size: 'M', rating: '4' }),
  listed('1000-3', 'Test Atelier Navy Suit', ["men's blazers + suits"]), listed('1000-4', 'Gone Jacket', [outerwear], { available: false }),
  listed('1000-5', 'Test Atelier Grey Blazer', ["men's blazers + suits"], { option: 'Title', size: 'Default Title', written: 'M (40)', rating: 'x' }),
  listed('1000-6', 'Test Atelier Green Sweater', [tops]), listed('1000-7', 'Test Atelier Silk Size M Button Down', [tops]), listed('1000-8', 'Test Atelier Green Piece', [tops]),
  listed('1000-10', 'Test Atelier Cotton Shirt', [tops], { colour: '', about: 'Test Atelier cotton t-shirt' }),
  listed('1000-9', 'Test Atelier Leather Sneakers', ["men's shoes"]),
] });

export const dataFile = JSON.stringify({
  id: 1, title: 'Test Atelier Olive Jacket', handle: '1000-1', vendor: 'Test Atelier', type: '', tags: [outerwear, 'green'], description: body('2', 'L'), images: ['//cdn.example/ina.png'], options: [{ name: 'Size' }],
  variants: [{ id: 41, option1: 'L', option2: null, option3: null, price: 30000, available: true }],
});
export const page = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body></body></html>';
