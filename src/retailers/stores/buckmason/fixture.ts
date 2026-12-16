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

export const listing = `# Men's Tees
- [Test Curved Hem Tee](https://www.buckmason.com/products/test-tee) — Our signature curved hem tee.
- [Boxy Heavy Tee](https://www.buckmason.com/products/boxy-heavy-tee) — Our heaviest relaxed knit.
- [Elsewhere](https://evil.example/products/x) — Not ours.
`;
