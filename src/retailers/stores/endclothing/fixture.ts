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

const entry = (handle: string, vendor: string, title: string, group: string, sizes: [string, boolean][], gender = 'Mens') => ({
  handle, vendor, title, product_type: group, tags: [`gender:${gender}`, 'cat_high:Apparel', `cat_low:${group}`], body_html: '<p>100% cotton.</p>', images: [{ src: `https://cdn.shopify.com/s/files/${handle}.jpg` }],
  options: [{ name: 'Size' }], variants: sizes.map(([option1, available]) => ({ option1, option2: null, option3: null, price: '59.00', available, sku: `AC12345-${option1}-WshdBlck` })),
});
/** Every collection answers with the same invented pieces. Two makers are named after a garment they are not selling here. */
export const listing = JSON.stringify({ products: [
  entry('testmaker-heavy-t-shirt-tm001-blk', 'Testmaker', 'Testmaker Heavy T-Shirt', 'T-Shirts', [['XSmall', true], ['Large', false], ['2 (XL)', true]]),
  entry('polo-testers-jumper-pt1', 'Polo Testers', 'Polo Testers Cable Jumper', 'Jumpers', [['(M-ASIA/S-US)', true]]),
  entry('testmaker-knit-polo-tm2', 'Testmaker', 'Testmaker Knit Polo', 'Jumpers', [['Medium', true]]),
  entry('jeans-testers-pant-jt1', 'Jeans Testers Co', 'Jeans Testers Co Landing Pant', 'Straight Leg Trousers', [['28 inch Waist x 32 inch Leg', true], ['30"', true], ['32x 34', false]]),
  entry('testmaker-overshirt-tm3', 'Testmaker', 'Testmaker Check Overshirt', 'Shirt Jackets', [['IT46', true]]),
  entry('testmaker-wax-jacket-tm4', 'Testmaker', 'Testmaker Wax Jacket', 'Shirt Jackets', [['40 (Medium)', true]]),
  entry('testmaker-cap-tm5', 'Testmaker', 'Testmaker T-Shirt Cap', 'Caps', [['One Size', true]]),
  entry('testmaker-womens-tee-tm6', 'Testmaker', 'Testmaker Baby T-Shirt', 'T-Shirts', [['Small', true]], 'Womens'),
] });

/** The drawer with the size guide. The shop fills the same one with sizes of other countries, with a body, or with the garment. */
export const guidePage = (...rows: string[][]) => `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.27"}; Shopify.country = "US";</script></head><body><h1>Testmaker Heavy T-Shirt</h1>
<p>Model is 6ft/1.83m, with a 37.5/93cm chest, and is wearing a size Medium</p><dialog><div class="drw-SizeGuide"><h2 class="drw-SizeGuide_Title">Testmaker size guide</h2>
<div class="drw-SizeGuide_Table"><table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div></div></dialog></body></html>`;

export const conversionPage = `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.27"}; Shopify.country = "US";</script></head><body><h1>Testmaker Heavy T-Shirt</h1><p>Style Code: TM001-BLK</p>
<table><thead><tr><th></th><th>UK/US</th><th>EU/FR/IT</th></tr></thead>
<tbody><tr><td>Small</td><td>34-36</td><td>46</td></tr><tr><td>Medium</td><td>38-40</td><td>48</td></tr></tbody></table></body></html>`;
