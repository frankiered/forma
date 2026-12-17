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
/** A listing joins styles that were numbered apart, and gives a price without a currency. */
const shown = (ccId: string, colour: string, effectivePrice: string, inventoryStatus: string) =>
  ({ ccId, ccName: 'family', ccShortDescription: colour, effectivePrice, inventoryStatus, images: [{ type: 'Z', path: '/webcontent/0001/001/001/cn1.jpg' }, { type: 'P01_PRST', path: `webcontent/0001/001/${ccId.slice(-3)}/cn2.png` }] });
const styles = [
  { styleId: '900001', styleName: 'Sample Soft T-Shirt', webProductType: 'mens tees', styleColors: [shown('900001011', 'Navy Blue', '50.0', 'Low'), shown('900001001', 'Optic White', '39.99', 'Out of Stock'), shown('900007002', 'Forest "Deep" Green', '50.0', 'In Stock')] },
  { styleId: '900003', styleName: 'Sample Henley', webProductType: 'mens tees', styleColors: [shown('900003002', 'Black', '', '')] },
  { styleId: '900004', styleName: 'Sample Soft Polo', webProductType: 'mens tees', styleColors: [shown('900004001', 'Black', '60.0', 'In Stock')] },
  { styleId: '900005', styleName: 'Sample Suit Vest', webProductType: 'mens suits', styleColors: [shown('900005001', 'Black', '60.0', 'In Stock')] },
];
export const listing = (market = 'us') => {
  const text = `9:{"market":"${market}","locale":"en_US"}\na:{"products":${JSON.stringify(styles)},"total":4}`;
  return `<html><body>${chunk(text.slice(0, 120))}<p>between</p>${chunk(text.slice(120))}</body></html>`;
};
