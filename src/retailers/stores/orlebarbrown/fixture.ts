// Invented product. It copies the structure of the shop's product file and size guide, not its numbers.
export const URL_OB = 'https://www.orlebarbrown.com/products/ob-test-white-t-shirts-000001';

export const dataFile = JSON.stringify({
  id: 1, title: 'Ob-Test', handle: 'ob-test-white-t-shirts-000001', vendor: 'ORLEBAR BROWN', type: 'Tailored Fit Crew Neck T-Shirt in Mid Grey Melange',
  description: '<ul><li>Tailored fit</li><li>Curved hem</li><li>Item No. 000001</li></ul><p>Crafted from 100% cotton for softness.</p>',
  images: ['//cdn.example/ob-1.jpg'], options: [{ name: 'Colour', position: 1 }, { name: 'Size', position: 2 }],
  variants: [
    { id: 21, option1: 'MID GREY', option2: 'S', price: 9500, available: true, barcode: '5000000000012' },
    { id: 22, option1: 'MID GREY', option2: 'M', price: 9500, available: false, barcode: '5000000000029' },
  ],
});

const head = '<thead><tr><th>SIZE NAME</th><th>UK/US size</th><th>Euro size</th><th>CHEST SIZE</th><th>NECK SIZE</th><th>SLEEVE SIZE</th></tr></thead>';
const row = (cells: string[]) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
const table = (rows: string[][]) => `<table>${head}<tbody>${rows.map(row).join('')}</tbody></table>`;

export const page = (currency = 'USD') => `<html><head><meta property="og:price:currency" content="${currency}"></head><body>
<div class="ob-size-guide-template"><div class="ob-size-gude-container"><h2>SIZE GUIDE</h2>
<select id="unitSelector"><option value="inches">inches (")</option><option value="cm">Centimeters (cm)</option></select>
<div id="tableInches" class="table-container">${table([['S', '38', '48', '37.5" - 39"', '15" - 15.5"', '32.5" - 33"'], ['M', '40', '50', '39" - 41"', '15.5" - 16"', '33" - 34"']])}</div>
<div id="tableCm" class="table-container">${table([['S', '38', '48', '95cm - 99cm', '37.5cm - 38.5cm', '82.5cm - 84cm'], ['M', '40', '50', '99cm - 104cm', '38.5cm - 40.5cm', '84cm - 86cm']])}</div>
</div></div></body></html>`;

export const collection = JSON.stringify({ products: [{ handle: 'ob-test-white-t-shirts-000001', title: 'Ob-Test' }] });
