// Invented product. It copies the structure of the shop's product file and size guide, not its numbers.
export const URL_SUNSPEL = 'https://us.sunspel.com/products/mens-test-crew-tee-white';

export const dataFile = JSON.stringify({
  id: 1, title: "Men's Test Crew T-shirt in White", handle: 'mens-test-crew-tee-white', vendor: 'Sunspel', type: 'Mens T-Shirt',
  description: '<p>A test T-shirt in cotton jersey, with a clean, slim fit.</p><p>Product Code: MTEST0001-WHAA</p>',
  images: ['//cdn.example/test-1.jpg'], options: [{ name: 'Size', position: 1, values: ['XS', 'S', 'M'] }],
  variants: [
    { id: 11, option1: 'XS', price: 9800, available: true, barcode: '' },
    { id: 12, option1: 'S', price: 9800, available: false, barcode: '' },
    { id: 13, option1: 'M', price: 9800, available: true, barcode: '' },
  ],
});

const row = (label: string, cells: string[]) => `<tr><th>${label}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
const sizes = row('Size', ['XS', 'S', 'M']);

export const page = (currency = 'USD', conversion = 'centimetres') => `<html><head><meta property="og:price:currency" content="${currency}"></head><body>
<h1 class="prd-Detail_Title">Test Crew T-shirt</h1>
<size-guide data-conversion="${conversion}"><div class="prd-SizeGuide_Subtitle">This T-shirt has a slim fit. Use the information below to find your size.</div>
<div data-tab="additional"><table><tr><td>Slim Fit</td><td>A close fit at the chest.</td></tr></table></div>
<div data-tab="body"><animate-table data-size-guide-el="body"><table>${sizes}${row('Chest', ['84-86', '89-91', '94-96'])}${row('Waist', ['69-71', '74-76', '79-81'])}</table></animate-table></div>
<div data-tab="garment"><animate-table data-size-guide-el="garment"><table>${sizes}${row('1/2 Chest', ['42', '45', '48'])}${row('Sleeve Length', ['21', '21.5', '22'])}${row('Back Length', ['66.5', '68.5', '70.5'])}</table></animate-table></div>
</size-guide></body></html>`;

export const collection = JSON.stringify({ products: [{ handle: 'test-tee-white', title: "Men's Test Tee in White" }, { handle: 'bad handle/..', title: 'x' }] });
