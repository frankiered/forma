// Invented product. The structure copies a rag & bone (Salesforce Commerce Cloud) page: schema.org data plus a data-product attribute.
const entities = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const size = (s: string, available: boolean) => ({ size: s, hasSizeAttribute: true, available, availability: { isSoldOut: !available, stock: available ? 1 : 0 } });
export const dataProduct = (over: Record<string, unknown> = {}) => ({
  id: 'T0001_100', productName: 'Test Slub Tee', masterPid: 'T0001', styleID: 'T0001',
  price: { sales: { value: 98, currency: 'USD' } },
  variationAttributes: [{ attributeId: 'color', values: [{ displayValue: 'Test White', selected: true }, { displayValue: 'Test Black', selected: false }] }],
  variantsAvailabilityModels: [size('S', true), size('M', true), size('L', false)],
  fitAndSizing: '&bull; Classic fit short sleeve tee</br>&bull; Size Medium: Back length 27.5", chest 42", sweep 42", sleeve length 17.5"</br>&bull; Model is 6\'0" wearing a size medium',
  featuresAndDetails: '&bull; Slub jersey</br>&bull; 100% Cotton</br>&bull; Imported',
  ...over,
});
export const page = (data: unknown = dataProduct(), price = '98.00') => `<html><head><script type="application/ld+json">{"@context":"http://schema.org/","@type":"Product","name":"Test Slub Tee","description":"<p>A test tee.</p>","sku":"T0001_100","image":["https://cdn.example.net/test.jpg"],"offers":{"@type":"Offer","priceCurrency":"USD","price":"${price}","availability":"http://schema.org/InStock"}}</script></head>
<body><div data-product="${entities(JSON.stringify(data))}"></div></body></html>`;

interface Tile { name: string; id: string; prices: string; variant?: string; swatches?: string[] }
const tile = (t: Tile) => `<section
    class="b-product_tile "
    aria-label="${entities(t.name)}" data-product-name="${entities(t.name)}" data-product-id="${t.id}"
    data-analytics="${entities(JSON.stringify({ id: t.id, ...(t.variant ? { variant: t.variant } : {}), discount: '0' }))}">
  <p class="b-product_tile-no_available" data-ref="soldOutTileMessage" hidden>Sold out</p>
  <div data-images="${entities(JSON.stringify([{ srcset: `https://cdn.media.amplience.net/i/rb/${t.id}-A/Test-1?$small$&fmt=auto` }]))}"></div>
  <h2><a href="/p/test-${t.id}.html" class="b-product_tile-link">${entities(t.name)}</a></h2>
  <h3 data-tau-price="product_price">${t.prices}</h3>
  ${(t.swatches ?? []).map((s) => `<span data-color-name="${s}"></span>`).join('')}
</section>`;
const cost = (kind: string, amount: string) => `<span class="b-price-item" data-tau-price="${kind}"\n>\n $${amount}\n\n</span>`;
export const listing = `<html><head><script>window.data = { "currency": "USD" };</script></head><body>${[
  tile({ name: 'Test Slub Tee', id: 'T0001_100', prices: cost('list', '98.00'), variant: 'TEST WHITE', swatches: ['Test White', 'Test Black'] }),
  tile({ name: 'Test Boxy Tee & Co', id: 'T0002', prices: cost('old', '1,200.00') + cost('new', '1,050.00'), swatches: ['Grey', 'Grey'] }),
  tile({ name: 'Test Henley', id: 'T0003', prices: '', swatches: ['Grey', 'Navy'] }),
  tile({ name: 'Test Polo', id: 'T0004', prices: cost('list', '98.00') }), tile({ name: 'Test Waistcoat', id: 'T0005', prices: cost('list', '98.00') }), tile({ name: 'Test Wool Socks', id: 'T0006', prices: cost('list', '28.00') }),
].join('\n')}</body></html>`;
