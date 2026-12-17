// Invented page that copies the structure of a Massimo Dutti product page. Nothing here is real.
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
export const massimoGuide = (size: string, rows: [string, string][]) => `
<div role="radiogroup" class="size-guide-sizes">${['S', 'M'].map((s) => `<button role="radio" aria-checked="${s === size}"><span> ${s} </span></button>`).join('')}</div>
${rows.map(([l, v]) => `<div class="size-guide-table__row"><div class="size-guide-table__label"><h2>${l}</h2></div><div><div class="size-guide-table__cell"><span>${v}</span> cm</div></div></div>`).join('')}
<p>The contours have been calculated by measuring the garment flat and multiplying each measurement by two.</p>`;
export const massimoFixture = (guide = '', button = 'ADD SIZE S TO BAG') => `<html><head>${ld({
  '@type': 'ProductGroup', name: 'Demo pique polo shirt', url: 'https://www.massimodutti.com/us/demo-polo-l77', brand: { name: 'Massimo Dutti' },
  hasVariant: [
    { '@type': 'Product', color: 'ECRU', size: ['S', 'M'], offers: { priceCurrency: 'USD', price: 69.9, availability: 'https://schema.org/InStock' } },
    { '@type': 'Product', color: 'BLACK', size: ['S', 'M'], offers: { priceCurrency: 'USD', price: 69.9, availability: 'https://schema.org/OutOfStock' } },
  ],
})}</head><body><h1>Demo pique polo shirt</h1><div>Ref. 0123/456</div><button>${button}</button><p>Polo shirt made of cotton piqué.</p>${guide}</body></html>`;

type Size = [name: string, stock: 'SHOW' | 'SOLD_OUT' | 'COMING_SOON', numbers?: Record<string, number>];
/** One piece of a section, as the page loads it. It carries every color and size, and for most sizes the numbers of the size guide. Prices are in cents. */
export const massimoPiece = (name: string, colours: [name: string, sizes: Size[]][], { id = '00123456', price = '6990', section = 'MEN', type = 'Clothing' } = {}) => ({
  id: 7, type: 'BundleBean', name, sectionNameEN: section, productType: type, productUrl: `${name.toLowerCase().replace(/\W+/g, '-')}-l${id}`, mainColorid: '0', isBuyable: true,
  bundleProductSummaries: [{
    id: 8, name, productUrl: `${name.toLowerCase().replace(/\W+/g, '-')}-l${id}`,
    detail: {
      longDescription: 'An invented piece. Straight hem.', composition: [{ part: '1', composition: [{ name: 'cotton', percentage: '95' }, { name: 'elastane', percentage: '5' }] }],
      colors: colours.map(([colour, sizes], i) => ({
        id: String(i), name: colour, sizes: sizes.map(([size, visibilityValue, numbers]) => ({
          name: size, price, isBuyable: true, visibilityValue, ...(numbers ? { skuDimensions: Object.entries(numbers).map(([dimensionName, value]) => ({ dimensionName, value })) } : {}),
        })),
      })),
      xmedia: colours.map((_, i) => ({ path: `/${i}`, colorCode: String(i), xmediaItems: [{ medias: ['r1', 'o1', 'o6'].map((originalName) => ({ extraInfo: { originalName, deliveryUrl: `https://static.massimodutti.net/assets/${id}-${i}-${originalName}.jpg?ts=1` } })) }] })),
    },
  }],
});
export const massimoSection = (products: unknown[], { currency = 'USD', url = 'https://www.massimodutti.com/us/men/t-shirts-n1369' } = {}) => ({
  url, html: `<html><script>{"currencyCode":"${currency}"}</script></html>`, answers: [{ url: 'https://www.massimodutti.com/itxrest/3/catalog/store/1/2/productsArray?languageId=-1', text: JSON.stringify({ products }) }],
});
/** The same pieces as they stand in the page itself, where the first of a section are written before it is sent. Another order of things, the same facts. */
export const massimoWritten = (products: ReturnType<typeof massimoPiece>[], { currency = 'USD', url = 'https://www.massimodutti.com/us/men/coats-n1344' } = {}) => {
  const inside = products.flatMap(({ bundleProductSummaries, productUrl, sectionNameEN, productType, name }) => bundleProductSummaries.map(({ detail }) => ({
    id: 9, type: 'ProductBean', name, sectionNameEN, productType, locationPath: `/us/${productUrl}?pelement=9`, colors: detail.colors.map((c) => ({
      ...c, compositionDetail: { parts: detail.composition.map((p) => ({ id: p.part, description: 'OUTER SHELL', areas: [{ id: '1', components: p.composition.map((x) => ({ material: x.name, percentage: `${x.percentage}%` })) }], components: [] })) },
    })), bundleProducts: [], detail: { longDescription: detail.longDescription, xmedia: detail.xmedia },
  })));
  return { url, html: `<html><script>{"currencyCode":"${currency}"}</script><script id="mdfrontw-state" type="application/json">${JSON.stringify({ TRANSFER_PRODUCTS_WITH_IDS: { categoryId: '1', ids: '9', products: inside } })}</script></html>`, answers: [] as { url: string; text: string }[] };
};
