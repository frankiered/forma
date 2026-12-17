// Invented products. The structure copies the Markdown and page data the shop publishes.
export const product = `---
title: "Navy Test Curved Hem Tee"
url: "https://www.buckmason.com/products/navy-test-tee"
canonical_url: "https://www.buckmason.com/products/test-tee"
image: "https://cdn.shopify.com/x.jpg"
page_type: "product_colorway"
color: "navy"
---

# Navy Test Curved Hem Tee

## Key facts

- Color: navy
- Price: $44
- Availability: in stock
- Fit: Curved Hem
- Fabric: 100% pima cotton

## Fit

Classic fit short sleeve crewneck tee with our signature curved hem.

## Sizes

- S: in stock
- M: in stock
- L: sold out
`;

export const hub = `---
title: "Test Curved Hem Tee"
page_type: "product_hub"
---
# Test Curved Hem Tee

## Key facts

- Fit: Curved Hem
- Fabric: 100% pima cotton
- Price: $44
- Sizes offered: S, M

## Colorways

- [Navy Test Curved Hem Tee](https://www.buckmason.com/products/navy-test-tee) — $44, available
- [White Test Curved Hem Tee](https://www.buckmason.com/products/white-test-tee) — $44, sold out
`;

export const pageData = JSON.stringify({
  result: { data: { product: {
    handle: 'navy-test-tee',
    sizing: {
      sizing_table_garment: '<table><tbody><tr><th>Size</th><th>Chest</th><th>Garment Length</th></tr><tr><th>S</th><td>19 1/2</td><td>27</td></tr><tr><th>M</th><td>20 1/2</td><td>27 3/4</td></tr></tbody></table>',
      measurement_copy_garment: '<p>Measurements reflect garment dimensions. All units are in inches.</p>',
      sizing_table_body: '<table><tr><th>Size</th><th>Chest</th></tr><tr><th>S</th><td>35-37</td></tr><tr><th>M</th><td>38-40</td></tr></table>',
      measurement_copy_body: '<p>Body measurements in inches.</p>',
    },
  } } },
});

const way = (handle: string, title: string, mid: number, variants: [string, boolean][], price = 48) => ({
  handle, title, unlisted: false, first_product_price: price, product_line: { mid }, media: [{ src: `cdnf:/${handle}.jpg?v=1` }], variants: variants.map(([size, available]) => ({ title: size, available })),
});
const line = (mid: number, name: string, group: string, handle: string, colour: string, shade: string, gender = 'm') => ({
  mid, name, fe_category_name: group, gender, filters: { fit: ['standard'], fabric: ['Cotton'], hem: ['curved'] }, colors: { standard: [{ name: colour, handle, group: shade }] },
});
/** The page data of a collection. Every collection answers with the same invented pieces. */
export const collection = JSON.stringify({ result: { data: { collection: {
  products: [
    way('navy-test-tee', 'Navy Test Curved Hem Tee', 1, [['M', true], ['L', false]]), way('d035-test-jean', 'D035 Test Jean', 2, [['32', true]], 228), way('grey-test-jacket', 'Grey Test Jacket', 3, [['40R', true]], 598),
    way('black-test-sweatpant', 'Black Test Sweatpant', 4, [['M', true]]), way('oat-field-shirt', 'Oat Felted Field Shirt', 5, [['M', true]]), way('black-test-tank', 'Black Test Tank', 6, [['M', true]]),
    way('white-womens-tee', 'White Test Tee', 7, [['M', true]]), { ...way('hidden-tee', 'Hidden Test Tee', 1, [['M', true]]), unlisted: true }, way('stray-tee', 'Stray Tee', 99, [['M', true]]),
  ],
  product_lines: [
    line(1, 'Test Curved Hem Tee', 'Tees', 'navy-test-tee', 'navy', 'Blues'), line(2, 'Test Jean', 'Jeans', 'd035-test-jean', 'd035', 'Blues'), line(3, 'Test Jacket', 'Jackets', 'grey-test-jacket', 'grey', 'Greys'),
    line(4, 'Test Sweatpant', 'Sweats', 'black-test-sweatpant', 'black', 'Blacks'), line(5, 'Felted Field Shirt', 'Jackets', 'oat-field-shirt', 'oat', 'Whites'), line(6, 'Test Tank', 'Tanks', 'black-test-tank', 'black', 'Blacks'),
    line(7, 'Test Tee', 'Tees', 'white-womens-tee', 'white', 'Whites', 'f'),
  ],
} } } });
