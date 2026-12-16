// Invented product that copies the structure of the shop's public product file and size guide.
export const file = JSON.stringify({
  title: 'The Sample Organic Crew | Chalk', handle: 'sample-organic-crew-chalk', vendor: 'Everlane', type: 'Knit Tops', tags: ['category: knit tops', 'subcategory: tees and tanks', 'male'],
  description: '<p>Made with 100% OCS-certified organic cotton. Straight hem.</p>',
  images: ['//cdn.shopify.com/s/files/sample-1.jpg'], options: [{ name: 'Size', position: 1, values: ['S', 'M', 'L'] }],
  variants: [
    { id: 101, option1: 'S', price: 3400, available: true, barcode: '0-00001-00001-1,0-00001-00002-2' },
    { id: 102, option1: 'M', price: 3400, available: false, barcode: null },
    { id: 103, option1: 'L', price: 3400, available: true, barcode: '' },
  ],
});
const table = (kind: string, head: string[], inches: string[][], cm: string[][]) =>
  `<table data-table="${kind}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` +
  [['inches', inches], ['centimeters', cm]].map(([unit, rows]) => `<tbody data-measurements="${unit as string}">${(rows as string[][]).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>`).join('') + '</table>';
export const page = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body><h1>The Sample Organic Crew</h1><h3>Size Guide</h3>
${table('size-guide', ['US Alpha Size', 'Chest', 'Neck'], [['S', ' 35 - 37"', ' 14.5"'], ['M', ' 38 - 40"', ' 15"'], ['L', ' 41 - 43"', ' 15.5"']], [['S', '88.9 - 94.0', '36.8'], ['M', '96.5 - 101.6', '38.1'], ['L', '104.1 - 109.2', '39.4']])}
${table('garment', ['POINT OF MEASURE', 'Garment: Length', 'Garment: Chest'], [['S', ' 27 3/4"', ' 38"'], ['M', ' 28 1/2"', ' 41"'], ['L', ' 29 1/4"', ' 44"']], [['S', '70.5', '96.5'], ['M', '72.4', '104.1'], ['L', '74.3', '111.8']])}
</body></html>`;
