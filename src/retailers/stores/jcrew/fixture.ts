// Invented product that copies the structure of the page's embedded data. Codes and prices are made up.
const sku = (id: string, colorCode: string, colorName: string, sizeCode: string, size: string, orderable: boolean) =>
  [id, { colorCode, colorName, sizeCode, size, orderable, modelHeight: '', modelSize: '', price: { amount: 36.5, formatted: '$36.50' } }] as const;
const product = {
  productCode: 'XX101', productName: 'Sample Tee', url: '/p/mens/categories/clothing/tshirts-and-polos/t-shirts/sample-tee/XX101', gender: 'men', fit: 'Classic',
  productDescriptionRomance: 'A soft tee&mdash;washed twice. Straight hem.', productDescriptionTech: ['100% cotton.', 'Short sleeves.', 'Machine wash.'],
  sizeChart: '0,0', listPrice: { amount: 36.5, formatted: '$36.50' },
  skus: Object.fromEntries([
    sku('1', 'WT0002', 'WHITE', 'M', 'MEDIUM', true), sku('2', 'WT0002', 'WHITE', 'L', 'LARGE', false),
    sku('3', 'WT0002', 'WHITE', 'M-T', 'TALL SIZE MEDIUM', true), sku('4', 'NA6445', 'DEEP NAVY', 'M', 'MEDIUM', true),
  ]),
};
const state = { props: { initialState: { products: { productsByProductCode: { XX101: product, OTHER: { productCode: 'OTHER', skus: {} } } } } } };
export const page = `<html><head><title>Sample Tee</title></head><body><h1>Sample Tee</h1><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(state)}</script></body></html>`;
export const empty = '<html><body>Access denied</body></html>';
/** A page for two fits of one piece: each fit has its own name and address, and the top level holds neither. */
const tee = '/m/mens/categories/clothing/tshirts-and-polos/t-shirts';
const fits = { props: { initialState: { products: { productsByProductCode: { MP001: { productCode: 'MP001', variationsData: {
  Classic: { child: { XX101: { details: { ...product, url: `${tee}/sample-tee/MP001` } } } },
  Slim: { child: { XX102: { details: { ...product, productName: 'Slim Sample Tee', fit: 'Slim', url: `${tee}/slim-sample-tee/MP001` } } } },
} } } } } } };
export const fitsPage = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(fits)}</script></body></html>`;
/** Trousers with a few numbers of their own, all for one size. */
const chino = {
  ...product, productCode: 'MP002', productName: 'Sample chino pant', fit: 'Straight', url: '/m/mens/categories/clothing/pants-and-chinos/sample-chino-pant/MP002',
  productDescriptionFit: ['Sits below waist.', 'Front rise: 10 3/4"; 15 1/2" leg opening (based on size 32/32).'],
  skus: Object.fromEntries([sku('1', 'KH0001', 'KHAKI', '32/32', '32/32', true), sku('2', 'KH0001', 'KHAKI', '34/32', '34/32', true)]),
};
export const chinoPage = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { initialState: { products: { productsByProductCode: { MP002: chino } } } } })}</script></body></html>`;
/** A page for several washes: the pieces lie one level higher than on a page for several fits. */
const washes = { MP003: { productCode: 'MP003', child: { XX201: { details: { ...chino, productName: 'Sample chino pant in dark wash', url: '/m/mens/categories/clothing/pants-and-chinos/sample-chino-pant-in-dark-wash/MP003' } } } } };
export const washesPage = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { initialState: { products: { productsByProductCode: washes } } } })}</script></body></html>`;

const colors = [{ colorCode: 'WT0002', colorName: 'WHITE', skuShotTypes: ['_d1', '_m'] }, { colorCode: 'NA6445', colorName: 'DEEP NAVY', skuShotTypes: ['_m'] }, { colorCode: 'RD0001', colorName: 'OLD RED', skuShotTypes: [] }];
const tile = (productCode: string, productDescription: string, shelf: string, over: Record<string, unknown> = {}) => ({
  productCode, productDescription, primaryCategoryId: `mens|categories|clothing|${shelf}`, extendedSize: 'Classic', tiles: ['WT0002'], colors, listPrice: { amount: 36.5 }, searchPrice: 36.5, now: null, familyPrice: null, badge: null,
  url: `/p/mens/categories/clothing/${shelf.replace('|', '/')}/${productCode.toLowerCase()}/${productCode}?display=standard&fit=Classic`, ...over,
});
const onSale = {
  listPrice: { amount: 50 }, now: { amount: 36.5 },
  badge: { debugData: { lowInventoryStatus: { colorStats: { wT0002: { orderable: 3, total: 8 }, nA6445: { orderable: 0, total: 8 } } } } },
};
const tiles = [
  tile('XX101', 'Sample tee &amp; friends', 'tshirts-and-polos|t-shirts', onSale), tile('XX101', 'Sample tee &amp; friends', 'tshirts-and-polos|t-shirts', { ...onSale, tiles: ['NA6445'] }),
  tile('XX104', 'Sample cotton henley', 'tshirts-and-polos|henley', { listPrice: { amount: 60 }, searchPrice: 29.5, selectColors: { amount: 29.5 } }),
  tile('XX202', 'Sample polo shirt', 'tshirts-and-polos|polos'), tile('XX203', 'Sample rugby henley', 'tshirts-and-polos|rugbys'),
  tile('XX404', 'Sample tee for women', 'tshirts-and-polos|t-shirts', { url: '/p/womens/categories/clothing/t-shirts/sample/XX404' }), tile('XX505', 'Sample wool beanie', 'accessories|hats'),
];
const listed = (productArray: unknown) => `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { initialState: { array: { data: { productArray } } } } })}</script></body></html>`;
export const listing = (cDisplayOn = 'standard_usd') => listed({ selectedRefinements: { cDisplayOn }, productList: [{ products: tiles }] });
/** What the shop sends now and then: the same page without its products. */
export const hollow = listed(undefined);
