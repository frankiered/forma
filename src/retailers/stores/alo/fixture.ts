// Invented product shaped like the shop's public product file and page. Not a copy of a real page.
export const URL_ALO = 'https://www.aloyoga.com/products/m9999x-sample-crewneck-tee-black';

export const dataFile = JSON.stringify({
  id: 1, title: 'Sample Crewneck Tee - Black', handle: 'm9999x-sample-crewneck-tee-black', vendor: 'Alo Yoga', type: 'Men:Tops:Short Sleeves',
  description: '<p>An invented relaxed tee for testing.</p>', images: ['//cdn.example/a.jpg', 'https://www.aloyoga.com/cdn/shop/files/a.jpg'],
  options: [{ name: 'Color' }, { name: 'Size' }],
  variants: [
    { id: 11, option1: 'Black', option2: 'S', price: 7800, available: true, barcode: '000000000017' },
    { id: 12, option1: 'Black', option2: 'M', price: 7800, available: false, barcode: '' },
    { id: 13, option1: 'Black', option2: 'L', price: 7800, available: true, barcode: null },
  ],
});

export const page = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"}; Shopify.country = "US";</script></head><body><h1>Sample Crewneck Tee</h1><script>var theme = {
  attribs: {"fabrication":"Soft invented jersey\\n90% Polyester, 10% Elastane\\nMachine wash cold.","fit":"True to size, relaxed fit"},
};</script>
<script type="application/ld+json">{"@type":"Product","review":[{"reviewBody":"Mine is 100% cotton feeling"}]}</script></body></html>`;
