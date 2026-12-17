// Invented pieces in the shape of the shop's public files. No real goods and no real numbers.
export const URL_ARC = 'https://www.resale.arcteryx.com/products/testa-jacket-mens_x000000001_night-sea';

const listed = (handle: string, title: string, tags: string[], size = 'M', body = 'Light and dry.') => ({
  handle, title, vendor: "Arc'teryx", product_type: 'X000000001', tags, body_html: `<p>${body}</p>`, images: [{ src: 'https://cdn.example/arc.jpg' }], options: [{ name: 'Size' }, { name: 'Condition' }],
  variants: [{ option1: size, option2: 'Excellent', option3: null, price: '120.00', available: true, featured_image: null }],
});
const men = "Men's";
export const shells = JSON.stringify({ products: [listed('testa-jacket-mens_x000000001_night-sea', "Testa Jacket Men's", [men, 'Shell Jackets', 'Blue', 'Night Sea']), listed('testa-jacket-womens_2_black', "Testa Jacket Women's", ["Women's", 'Shell Jackets', 'Black'])] });
export const fleece = JSON.stringify({ products: [listed('testo-hoody-mens_3_black', "Testo Hoody Men's", [men, 'Fleece', 'Black']), listed('testo-jacket-mens_4_black', "Testo Jacket Men's", [men, 'Fleece', 'Black'])] });
export const tops = JSON.stringify({ products: [
  listed('testu-crew-shirt-ss-mens_5_black', "Testu Crew Neck Shirt SS Men's", [men, 'Shirts and Tops', 'Black']), listed('testu-shirt-ls-mens_6_black', "Testu Shirt LS Men's", [men, 'Shirts and Tops', 'Black'], 'M', 'A woven shirt with a snap front.'),
  listed('testu-tank-mens_7_black', "Testu Tank Men's", [men, 'Shirts and Tops', 'Black']), listed('testu-polo-mens_8_black', "Testu Polo Shirt Men's", [men, 'Shirts and Tops', 'Black']), listed('testu-unclear-mens_9_black', "Testu Shirt SS Men's", [men, 'Shirts and Tops', 'Black']),
] });
export const pants = JSON.stringify({ products: [listed('testi-pant-mens_10_black', "Testi Pant Men's", [men, 'Pants', 'Black'], '33-R'), listed('testi-bib-mens_11_black', "Testi Bib Pant Men's", [men, 'Pants', 'Black'], 'MR')] });
export const dataFile = JSON.stringify({
  id: 1, title: "Testa Jacket Men's", handle: 'testa-jacket-mens_x000000001_night-sea', vendor: "Arc'teryx", type: 'X000000001', tags: [men, 'Shell Jackets', 'Blue', 'Night Sea'], description: '<p>Light and dry.</p>', images: ['//cdn.example/arc.jpg'], options: [{ name: 'Size' }, { name: 'Condition' }],
  variants: [{ id: 71, option1: 'M', option2: 'Excellent', option3: null, price: 12000, available: true }],
});
export const page = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body></body></html>';
