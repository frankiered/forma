// Invented product shaped like the shop's page: schema.org offers whose address names the size and colour. Not a copy of a real page.
export const URL_OUTNET = 'https://www.theoutnet.com/en-us/products/sample-brand-logo-print-cotton-jersey-t-shirt';

const offer = (size: string, stock: string, price = 98) => ({
  '@type': 'Offer', availability: `https://schema.org/${stock}`, price, priceCurrency: 'USD', sku: `0000-${size}`,
  url: `https://theoutnet.com/en-us/products/sample-brand-logo-print-cotton-jersey-t-shirt?Shirt+Size=${size}&Color=Off+White`,
});

export const page = (sizeWord = 'Shirt Size', sizes: [string, string][] = [['XL', 'OutOfStock'], ['M', 'InStock'], ['S', 'InStock']]) => `<html><head>
<script type="application/ld+json">{"@type":"Organization","name":"The Outnet ","url":"https://theoutnet.com/x"}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: 'Sample Brand Logo-Print Cotton-Jersey T-Shirt', brand: { '@type': 'Brand', name: 'Sample Brand' },
  description: 'An invented tee. Expertly crafted in Portugal...', image: ['https://cdn.shopify.com/s/files/sample.jpg'], sku: '0000-XS',
  offers: sizes.map(([size, stock]) => offer(size, stock)).map((o) => ({ ...o, url: o.url.replace('Shirt+Size', sizeWord.replace(' ', '+')) })),
})}</script></head><body><h1>Sample Brand Logo-Print Cotton-Jersey T-Shirt</h1>
<p>Model is 185cm and is wearing a Medium</p></body></html>`;

/** The shop's framework writes its page data as one flat list, where objects name keys and values by their place. */
function flatten(value: unknown): unknown[] {
  const flat: unknown[] = [];
  const put = (v: unknown): number => {
    if (v === null || v === undefined) return -5;
    const place = flat.push(null) - 1;
    flat[place] = Array.isArray(v) ? v.map(put) : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [`_${put(k)}`, put(x)])) : v;
    return place;
  };
  put(value);
  return flat;
}
/** A product page with the shop's advice on the fit, which stands with each size and may be in another language. */
export const advised = (html: string, advice: string[], size = 'L') => {
  const variant = (sizeAndFit: string) => ({ selectedOptions: [{ name: 'Shirt Size', value: size }, { name: 'Color', value: 'Off white' }], sizeAndFit: { value: sizeAndFit } });
  const data = { loaderData: { root: { marketCurrency: 'USD' }, 'routes/product': { product: { title: 'Sample', selectedOrFirstAvailableVariant: variant(advice[0]!), options: [{ name: 'Shirt Size', optionValues: advice.slice(1).map((a) => ({ name: size, firstSelectableVariant: variant(a) })) }] } } } };
  return html.replace('</body>', () => `<script>window.__reactRouterContext.streamController.enqueue(${JSON.stringify(`${JSON.stringify(flatten(data))}\n`)});</script></body>`);
};
interface Offer { size: string; colour: string; stock: boolean; price?: string; length?: string }
const firstOf = (o: Offer) => ({
  id: `gid://${o.colour}/${o.size}/${o.length ?? ''}`, availableForSale: o.stock, price: { amount: o.price ?? '98.0', currencyCode: 'USD' }, image: { url: `https://img.example.net/${o.colour.toLowerCase().replace(' ', '-')}.jpg` },
  selectedOptions: [{ name: 'Waist Size', value: o.size }, { name: 'Color', value: o.colour }, ...(o.length ? [{ name: 'Inseam Length', value: o.length }] : [])],
});
/** `options` holds, for each option of the shop, the first piece to be had with each of its values. */
export const listed = (handle: string, title: string, options: Record<string, Offer[]>) => ({
  title, handle, vendor: 'Sample Brand', productType: 'Clothing', images: { nodes: [{ url: `https://img.example.net/${handle}.jpg` }] },
  options: Object.entries(options).map(([name, values]) => ({ name, optionValues: values.map((v, i) => ({ name: `${i}`, firstSelectableVariant: firstOf(v) })) })),
});
export const section = (nodes: ReturnType<typeof listed>[], endCursor = '') => {
  const data = { loaderData: { root: { marketCurrency: 'USD' }, 'routes/men': { collection: { products: { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } } } } } };
  return `<html><body><script>window.__reactRouterContext.streamController.enqueue(${JSON.stringify(`${JSON.stringify(flatten(data))}\n`)});</script></body></html>`;
};
