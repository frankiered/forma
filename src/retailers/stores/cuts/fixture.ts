// Invented product that copies the structure of the shop's page: schema.org data, a visible fabric list and a search page.
const offer = (size: string, id: number, stock: string) =>
  ({ '@type': 'Offer', availability: `https://schema.org/${stock}`, price: 38, priceCurrency: 'USD', sku: `XX1-101-${size}`, url: `https://www.cutsclothing.com/products/sample-tee-chalk?variant=${id}` });
export const product = `<html><head><title>Sample Tee | Cuts Clothing</title>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Cuts' })}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', brand: { '@type': 'Brand', name: 'Cuts Clothing' }, description: 'A plain tee. ...', image: ['https://cdn.shopify.com/s/files/sample.jpg'],
  name: 'Sample Curve-Hem Tee | Chalk Signature-fit PYCA Pro', sku: 'XX1-101-S', url: 'https://www.cutsclothing.com/products/sample-tee-chalk',
  offers: [offer('S', 1, 'InStock'), offer('M', 2, 'OutOfStock'), offer('XL', 3, 'InStock'), { ...offer('XXL', 4, 'InStock'), sku: 'XX1-101' }],
})}</script></head>
<body><h1>Sample Curve-Hem Tee</h1><div><p>PYCA Pro</p><ul><li><p>62% polyester, 33% cotton, &amp; 5% spandex</p></li><li><p>Curved hem</p></li></ul></div></body></html>`;
export const pack = product.replace(/Sample Curve-Hem Tee \| Chalk Signature-fit PYCA Pro/g, 'Essential Tee 3-Pack | Mixed');
/** Writes a value the way the shop's framework does: one long list, where objects and lists name the places of their parts. */
function flat(root: unknown): string {
  const values: unknown[] = [];
  const put = (v: unknown): number => {
    if (v === null || v === undefined) return -5;
    const at = values.push(v) - 1;
    if (Array.isArray(v)) values[at] = v.map(put);
    else if (typeof v === 'object') values[at] = Object.fromEntries(Object.entries(v).map(([k, x]) => [`_${values.push(k) - 1}`, put(x)]));
    return at;
  };
  put(root);
  return JSON.stringify(values);
}
const listed = (handle: string, title: string, colour: string, options: Record<string, string>[], productType = 'Shirts') => ({
  title, handle, productType, description: 'An invented piece. 62% polyester, 33% cotton, 5% spandex', featuredImage: { url: 'https://cdn.shopify.com/s/files/sample.jpg' }, optionColor: { value: colour },
  variants: { nodes: options.map((o, i) => ({ availableForSale: i === 0, price: { amount: '38.0', currencyCode: 'USD' }, selectedOptions: Object.entries(o).map(([name, value]) => ({ name, value })) })) },
});
export const listing = (nodes: unknown[], endCursor: string | null = null) => `<html><body><script>window.__reactRouterContext.streamController.enqueue(${JSON.stringify(`${flat({
  loaderData: { root: { shop: 'x' }, 'routes/($locale).collections.$handle': { collection: { title: 'Sample', products: { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } } } } },
})}\n`)});</script><script>window.__reactRouterContext.streamController.enqueue("P12:-5\\n");</script></body></html>`;
export const tee = listed('sample-tee-chalk', 'Sample Curve-Hem Tee | Chalk Signature-fit', 'Chalk', [{ Size: 'S' }, { Size: 'XXL' }]);
export const knitButtonUp = listed('sample-knit-button-up', 'Sample Knit Button Up | Black', 'Black', [{ Size: 'M' }]);
export const zip = listed('sample-q-zip', 'Sample Fleece Q-Zip | Wolf', 'Wolf', [{ Size: 'M' }], 'Outerwear');
export const vest = listed('sample-vest', 'Sample Vest | Steel', 'Steel', [{ Size: 'M' }], 'Outerwear');
export const trouser = listed('sample-trouser', 'Sample Trouser | Coast', 'Coast', [{ Waist: '32', Inseam: '30"' }], 'Bottoms');
export const hat = listed('sample-hat', 'Sample Bucket Hat', 'Black', [{ Size: 'M' }], 'Accessories');
