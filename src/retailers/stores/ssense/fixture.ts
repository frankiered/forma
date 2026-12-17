// Invented product. The structure copies SSENSE's public pages: schema.org data plus a Next.js flight payload.
const sizes = [
  { name: 'S', stock: 3, gtin: '0000000000017', chest: 50, length: 70, shoulder: 44, sleeve: 21 },
  { name: 'M', stock: 0, gtin: null, chest: 52, length: 72, shoulder: 46, sleeve: 22 },
  { name: 'L', stock: 4, gtin: null, chest: 54, length: 74, shoulder: 48, sleeve: 23 },
];

const variants = sizes.map((s, i) => ({
  stock: s.stock, sku: `999001X0000${i}`, gtin: s.gtin,
  size: { id: 40 + i, name: s.name, conversion: s.name },
  measurements: [
    { metricName: 'chest', cm: s.chest, inch: 0 }, { metricName: 'length', cm: s.length, inch: 0 },
    { metricName: 'shoulder', cm: s.shoulder, inch: 0 }, { metricName: 'sleeve_length', cm: s.sleeve, inch: 0 },
  ],
}));

const productPayload = `b2:["$","$Lb8",null,{"product":{"newBrand":{"name":{"en":"Testmaker"}},"variants":${JSON.stringify(variants)},"id":"100200300","productCode":"999001X00000","compositionByLanguage":{"en":"100% cotton."},"descriptionByLanguage":{"en":"Cotton jersey T-shirt.\\r\\n\\r\\nSupplier color: Navy"},"countryOrigin":{"nameByLanguage":{"en":"Portugal"}},"model":{"sizeWorn":{"id":41,"name":"M"},"measurements":[{"metricName":"chest","cm":90,"inch":35.4},{"metricName":"height","cm":185,"inch":72.8}]}}}]\n`;

const ld = {
  '@context': 'https://schema.org', '@type': 'Product', productID: '100200300', name: 'Navy Crewneck T-shirt', sku: '999001X00000', brand: { '@type': 'Brand', name: 'Testmaker' },
  offers: { '@type': 'Offer', price: 120, priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: 'https://www.ssense.com/en-us/men/product/testmaker/navy-crewneck-t-shirt/100200300' },
  url: 'https://www.ssense.com/en-us/men/product/testmaker/navy-crewneck-t-shirt/100200300',
  description: 'Cotton jersey T-shirt.\r\n\r\nSupplier color: Navy', image: 'https://img.ssensemedia.com/images/999001X00000_1/testmaker-navy-crewneck-t-shirt.jpg',
};

/** The same page for another garment, with the names of what was measured on it. */
export const measured = (name: string, sizes: Record<string, Record<string, number>>) => product.replaceAll('Navy Crewneck T-shirt', name).replace(JSON.stringify(productPayload), () => JSON.stringify(productPayload.replace(JSON.stringify(variants), () => JSON.stringify(Object.entries(sizes).map(([size, cm], i) => ({
  stock: 1, sku: `999001X0000${i}`, gtin: null, size: { id: 40 + i, name: size }, measurements: Object.entries(cm).map(([metricName, n]) => ({ metricName, cm: n, inch: 0 })),
}))))));

export const product = `<html><head><title>Testmaker - Navy Crewneck T-shirt</title></head><body>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<h1>Testmaker<br/>Navy Crewneck T-shirt</h1>
<script>self.__next_f.push([1,${JSON.stringify(productPayload)}])</script>
<script>self.__next_f.push([1,${JSON.stringify('c:["$","div",null,{"className":"x"}]\n')}])</script>
</body></html>`;

export const withoutPayload = `<html><body><script type="application/ld+json">${JSON.stringify(ld)}</script></body></html>`;

const listedAs = (id: number, maker: string, name: string, price: number, stock = 'InStock') => {
  const url = `/en-us/men/product/${maker.toLowerCase()}/piece/${id}`;
  return `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Product', name, sku: `${id}`, brand: { '@type': 'Brand', name: maker }, image: `https://img.example.net/${id}.jpg`, url,
    offers: { '@type': 'Offer', price, priceCurrency: 'USD', availability: `https://schema.org/${stock}`, url },
  })}</script>`;
};
/** One section: each piece is a schema.org Product of its own. */
export const section = (...pieces: Parameters<typeof listedAs>[]) => `<html><body><script type="application/ld+json">{"@type":"BreadcrumbList","name":"Product"}</script>${pieces.map((p) => listedAs(...p)).join('')}</body></html>`;
