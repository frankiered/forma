// Invented pieces. They copy the structure of the shop's public files, not its goods, its numbers or its sellers.
export const URL_MARRKT = 'https://www.marrkt.com/products/test-flannel-shirt';

const listed = (handle: string, title: string, item: string, o: { tags?: string[]; price?: string; available?: boolean; options?: [string, string]; values?: [string, string]; body?: string } = {}) => ({
  handle, title, vendor: 'Test Maker', product_type: 'Tops', body_html: o.body ?? `<p>${title} by Test Maker.</p><p>100% Cotton<br>Made in Nowhere</p>`,
  tags: ['1226', 'brand:Test Maker', 'Clothing Size:M', 'colour:blue', `Item:${item}`, 'seller:An Invented Person', 'type:Tops', ...(o.tags ?? ['condition:Very Good'])],
  images: [{ src: 'https://cdn.example/marrkt.jpg' }], options: (o.options ?? ['Size', 'Color']).map((name) => ({ name })),
  variants: [{ option1: (o.values ?? ['M', 'Navy'])[0], option2: (o.values ?? ['M', 'Navy'])[1], option3: null, price: o.price ?? '96.00', available: o.available ?? true, featured_image: null }],
});

export const shirts = JSON.stringify({ products: [
  listed('test-flannel-shirt', 'Test Flannel Shirt', 'shirts'),
  listed('test-sold-shirt', 'Test Sold Shirt', 'shirts', { available: false, tags: ['condition:Good', 'SOLD'] }),
  listed('test-womens-shirt', 'Test Blouse Shirt', 'shirts', { tags: ['condition:Good', 'Womens'] }),
  listed('test-tagged-shirt', 'Test Tagged Shirt', 'shirts', { tags: ['condition:New With Tags'], options: ['Color', 'Size'], values: ['Green', 'L'] }),
  listed('test-silent-shirt', 'Test Silent Shirt', 'shirts', { tags: ['condition:'] }),
  listed('test-polo', 'Test Polo Shirt', 'polo shirts'),
  listed('test-odd-polo', 'Test Odd Polo Shirt', 'polo shirts', { values: ['3', 'Navy'] }), listed('test-french-polo', 'Test French Polo Shirt', 'polo shirts', { values: ['EU 50', 'Navy'] }),
] });
export const denim = JSON.stringify({ products: [
  listed('test-selvedge-jeans', 'Test Selvedge Jeans (32W X 30L)', 'denim', { values: ['3', 'Indigo'] }),
  listed('test-plain-jeans', 'Test Plain Jeans', 'denim', { values: ['34', 'Black'] }),
  listed('test-bib-overalls', 'Test Bib Overalls', 'denim'),
] });

export const home = (currency: string) => `<html><head><script>Shopify.currency = {"active":"${currency}","rate":"1.3"}; Shopify.country = "US";</script></head><body>Pre-owned menswear</body></html>`;

export const dataFile = JSON.stringify({
  id: 1, title: 'Test Flannel Shirt', handle: 'test-flannel-shirt', vendor: 'Test Maker', type: 'Tops', tags: ['brand:Test Maker', 'condition:Very Good', 'Item:shirts', 'seller:An Invented Person'],
  description: '<p>Test Flannel Shirt by Test Maker. Pit to pit 22 in, length 29 in.</p><p>100% Cotton</p>', images: ['//cdn.example/marrkt.jpg'], options: [{ name: 'Size' }, { name: 'Color' }],
  variants: [{ id: 11, option1: 'M', option2: 'Navy', option3: null, price: 9600, available: true }],
});
export const page = home('USD');
/** The shop's own tape stands on the piece's page alone, in a table without a head, above how it was taken. */
export const measured = (rows: [name: string, inches: string][]) => page.replace('</body>', `<div class="accordion"><input type="checkbox" id="size-guide" hidden><label class="accordion-header" for="size-guide"> Size guide </label><div class="accordion-body">
  <table class="size-guide-table">${rows.map(([name, n]) => `<tr> <td>${name}</td> <td>${n} inches</td> </tr>`).join('\n\n')}</table>
  <p>How we measure:<br> Chest - Armpit to Armpit<br> Sleeve - Armpit to Cuff<br> Length - Collar seam to Hem (not including collar height)</p></div></div>
  <table><tr><td>Chest</td><td>99 inches</td></tr></table></body>`);
/** A piece whose label says 3, and which the shop files under M. */
export const jeansFile = JSON.stringify({ ...JSON.parse(dataFile) as object, title: 'Test Selvedge Jeans (32W X 30L)', type: 'Bottoms', description: '<p>Test Selvedge Jeans by Test Maker.</p>', tags: ['brand:Test Maker', 'Clothing Size:M', 'condition:Good', 'Item:denim'],
  variants: [{ id: 12, option1: '3', option2: 'Indigo', option3: null, price: 9600, available: true }] });
