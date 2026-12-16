// Invented product. It copies the structure of standard schema.org product data on a shop page, not a real page.
export const URL_RL = 'https://www.ralphlauren.com/men-clothing-t-shirts/test-custom-slim-fit-jersey-t-shirt/000000.html';

const offer = (size: string, stock: string) => ({
  '@type': 'Product', name: 'Test Custom Slim Fit Jersey T-Shirt', color: 'Navy', size, sku: `000000-NVY-${size}`,
  offers: { '@type': 'Offer', price: '59.50', priceCurrency: 'USD', availability: `https://schema.org/${stock}` },
});

export const page = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"ProductGroup","name":"Test Custom Slim Fit Jersey T-Shirt",
"brand":{"@type":"Brand","name":"Polo Ralph Lauren"},"description":"A crewneck tee in soft cotton jersey. Custom Slim Fit: cut closer to the body, with a slim chest and waist. Machine washable. 100% cotton.",
"hasVariant":${JSON.stringify([offer('S', 'InStock'), offer('M', 'OutOfStock')])}}</script></head>
<body><h1>Test Custom Slim Fit Jersey T-Shirt</h1><p>The model is 6'1" and wears a medium.</p></body></html>`;

export const noData = '<html><body><h1>Access denied</h1></body></html>';
