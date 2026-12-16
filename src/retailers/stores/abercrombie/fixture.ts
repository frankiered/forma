// Invented product that copies the structure of the page's embedded Apollo state. Ids and prices are made up.
const prices = (amount: number) => ({ list: { originalPrice: `$${amount}`, listPriceUSD: amount, offerPriceUSD: amount } });
const sku = (productId: string, sizePrimary: string, sizeSecondary: string | null, inventoryStatus: string, amount = 35) =>
  ({ __typename: 'Sku', productId, shortSku: `${productId}${sizePrimary}`, sizePrimary: `${sizePrimary}_p`, sizeSecondary: sizeSecondary ? `${sizeSecondary}_s` : null, inventoryStatus, prices: prices(amount) });
const colour = (productId: string, swatchName: string, collection = '999') => ({
  productId, productName: 'Sample Heavy Tee', colorFamily: swatchName, swatchName, webItemNumber: `${collection}/124-0001-${productId}`, shortDescription: '100% Cotton', fabricDetails: 'BODY: 100% COTTON',
  longDescription: 'A boxy short-sleeve tee with a straight hem and a crew neckline.', sizeChartType: 'SIZECHART_ADULTS-MENS-TOPS', hasGarmentMeasurements: true, prices: prices(35),
  garmentMeasurements: { baseMeasurementSize: 'M', baseShoulderToHemMeasurement: '28.25"', baseSleeveLengthMeasurement: null },
  imageSet: { prod: [{ mainImageSrc: `https://img.example.invalid/${productId}_prod1` }] },
});
const state = {
  productId: '1001', country: 'US', currency: 'USD',
  CACHE: {
    ROOT_QUERY: {
      'collection({"productId":"1001"})': {
        collection: {
          products: [colour('1001', 'white'), colour('1002', 'dark navy'), { ...colour('2001', 'other', '888'), productName: 'Different Tee' }],
          skus: [sku('1001', 'M', 'Regular', 'Available'), sku('1001', 'M', 'Tall', 'Unavailable'), sku('1001', 'L', 'Regular', 'Available', 40), sku('1002', 'S', null, 'Available'), sku('2001', 'S', null, 'Available')],
        },
      },
    },
  },
};
export const page = `<html><head><title>Sample</title></head><body><script>window["APOLLO_STATE__product-mfe-web-service-ProductPageFrontend-config"] = ${JSON.stringify(state)};</script></body></html>`;
export const empty = '<html><body>Access denied</body></html>';
export const listing = `<html><body><a href="/shop/us/p/sample-heavy-tee-1001?seq=02&amp;faceout=model">a</a><a href="/shop/us/p/sample-heavy-tee-1001?seq=03">b</a><a href="/shop/us/p/sample-pocket-tee-2002">c</a><a href="/shop/us/mens-tops--1">d</a><a href="/shop/uk/p/sample-uk-tee-3003">e</a></body></html>`;
