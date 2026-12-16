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
