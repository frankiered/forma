// Invented product that copies the structure of the page: schema.org data plus the framework's streamed data chunks. Ids and prices are made up.
const sku = (id: string, size: string, status: string, price = 50, size2: string | null = null) =>
  ({ sku_id: id, description: size, inventory_status: { status }, price: { currency: 'USD', effective_price: price }, size_dimension1: size, size_dimension2: size2, isInstock: status === 'IN_STOCK', isOutOfStock: status === 'OUT_OF_STOCK' });
const names = {
  '900001001': { customer_choice_id: '900001001', style_id: '900001', description: 'Optic White', swatchImage: '/w/1.jpg' },
  '900001011': { customer_choice_id: '900001011', style_id: '900001', description: 'Navy Blue', swatchImage: '/w/2.jpg' },
  '900002001': { customer_choice_id: '900002001', style_id: '900002', description: 'Other Style Red' },
};
const stock = {
  '900001001': { inventory_status: 'IN_STOCK', customer_choice_id: '900001001', style_id: '900001', skus: [sku('9000010010001', 'S', 'IN_STOCK'), sku('9000010010002', 'M', 'OUT_OF_STOCK'), sku('9000010010003', 'L', 'IN_STOCK', 55, 'Tall')] },
  '900001011': { inventory_status: 'IN_STOCK', customer_choice_id: '900001011', style_id: '900001', skus: [sku('9000010110001', 'S', 'IN_STOCK')] },
  '900002001': { inventory_status: 'IN_STOCK', customer_choice_id: '900002001', style_id: '900002', skus: [sku('9000020010001', 'S', 'IN_STOCK')] },
};
const details = (bullets: string[]) => ({ name: 'Fabric', label: 'Fabric & care', description: null, bullets });
const chunk = (text: string) => `<script>self.__next_f.push(${JSON.stringify([1, text])})</script>`;
const linked = {
  '@context': 'https://schema.org', '@type': 'Product', brand: { '@type': 'Brand', name: 'Banana Republic' }, name: 'Sample Soft T-Shirt', productID: '900001001',
  description: 'A <i>nice</i> t-shirt. Standard Fit: A straight and easy fit. Crew neck. Straight hem. Product #900001',
  offers: [{ '@type': 'Offer', availability: 'https://schema.org/InStock', price: '50.00', priceCurrency: 'USD', sku: '9000010010001' }],
};
export const page = `<html><body><script type="application/ld+json">${JSON.stringify(linked)}</script>
${chunk(`7:{"other":{"style_id":"900002","sections":[${JSON.stringify(details(['100% polyester.']))}],"universal_style_id":"000900002"},"mine":{"style_id":"900001","sections":[${JSON.stringify(details(['100% cotton.', 'Machine wash.']))}],"universal_style_id":"000900001"},"customer_choices":${JSON.stringify(names)},"size_dimension1_list":[{"dimension":"S"}],"customer_choices":${JSON.stringify(stock)}}`)}</body></html>`;
export const empty = '<html><body>Access denied</body></html>';
export const listing = `<html><body><a href="/browse/product.do?pid=900001001">a</a><a href="/browse/product.do?pid=900001011">b</a><a href="/browse/product.do?pid=900003002&amp;vid=1">c</a><a href="/browse/category.do?cid=1">d</a></body></html>`;
