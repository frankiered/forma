// Invented product. It copies the structure of the shop's product file and size chart, not its numbers.
export const URL_JP = 'https://www.jamesperse.com/products/test-jersey-tee-white';

export const dataFile = JSON.stringify({
  id: 1, title: 'Test Jersey Tee - White', handle: 'test-jersey-tee-white', vendor: "Men's", type: 'Short Sleeve T',
  description: '<p>A lightweight 100% cotton tee with a clean drape and a crew neckline. Made in Japan.</p>',
  images: ['//cdn.example/jp-1.jpg'], options: [{ name: 'Size', position: 1 }, { name: 'Color', position: 2 }, { name: 'Warehouse', position: 3 }],
  variants: [
    { id: 31, option1: '0', option2: 'White', option3: 'JP', price: 16500, available: true, barcode: '190000000015' },
    { id: 32, option1: '1', option2: 'White', option3: 'JP', price: 16500, available: false, barcode: '190000000022' },
    { id: 33, option1: '2', option2: 'White', option3: 'JP', price: 16500, available: true, barcode: '' },
  ],
});

const both = (inches: number, cm: number) => `<td> ${inches} in <br> ${cm} cm </td>`;
const chart = (title: string) => `<div>${title}</div><table><thead><tr><th>SIZES</th><th>0 <br> XS</th><th>1 <br> S</th><th>2 <br> M</th></tr></thead><tbody>
<tr><th>Chest</th>${both(35, 88.9)}${both(37, 94)}${both(39, 99.1)}</tr>
<tr><th>True Waist</th>${both(28, 71.1)}${both(30, 76.2)}${both(32, 81.3)}</tr>
</tbody></table>`;

export const page = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body><script type="application/ld+json">{"@type":"Product","offers":{"priceCurrency": "USD","price":"165.00"}}</script>
<modal-dialog><p>These charts are general size guidelines. Sizes refer to body measure and not garment dimensions.</p>
${chart("Men's Body Measurements")}
<div>Sizing Conversions</div><table><tr><th>Size</th><th>Number</th></tr><tr><td>XS</td><td>0</td></tr></table>
</modal-dialog></body></html>`;

export const womensPage = page.replace("Men's Body Measurements", "Women's Body Measurements");
export const collection = JSON.stringify({ products: [{ handle: 'test-jersey-tee-white', title: 'Test Jersey Tee - White' }] });
