// Invented product in the shape of a Shopify storefront.
export const productJs = JSON.stringify({
  id: 1, title: 'Testmaker Heavy T-Shirt', handle: 'testmaker-heavy-t-shirt-tm001-blk', vendor: 'Testmaker', type: 'T-Shirts',
  description: '<p>Heavyweight cotton jersey T-shirt. 100% cotton. Made in Portugal.</p>',
  images: ['//www.endclothing.com/cdn/shop/files/a.jpg'],
  options: [{ name: 'Size', position: 1 }],
  variants: [
    { id: 11, option1: 'Small', price: 5900, available: true, barcode: '0000000000017' },
    { id: 12, option1: 'Medium', price: 5900, available: false, barcode: '' },
    { id: 13, option1: 'Large', price: 5900, available: true, barcode: null },
  ],
});

export const productPage = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.27"}; Shopify.country = "US";</script></head><body><h1>Testmaker Heavy T-Shirt</h1>
<p>Style Code: TM001-BLK</p>
<p>Model is 185cm and wears a size Medium.</p>
<h3>Garment measurements</h3>
<table><tr><th>Size</th><th>Small</th><th>Medium</th><th>Large</th></tr>
<tr><td>Pit to pit (cm)</td><td>52</td><td>54</td><td>56</td></tr>
<tr><td>Length (cm)</td><td>70</td><td>72</td><td>74</td></tr></table></body></html>`;

const entry = (handle: string, vendor: string, type: string) => ({ handle, vendor, product_type: type, title: handle });
export const listing = JSON.stringify({ products: [entry('testmaker-heavy-t-shirt-tm001-blk', 'Testmaker', 'T-Shirts'), entry('other-hoodie-oh1', 'Other', 'Hoodies'), entry('other-tee-ot1', 'Other', 'T-Shirts')] });

export const conversionPage = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.27"}; Shopify.country = "US";</script></head><body><h1>Testmaker Heavy T-Shirt</h1><p>Style Code: TM001-BLK</p>
<table><thead><tr><th></th><th>UK/US</th><th>EU/FR/IT</th></tr></thead>
<tbody><tr><td>Small</td><td>34-36</td><td>46</td></tr><tr><td>Medium</td><td>38-40</td><td>48</td></tr></tbody></table></body></html>`;
