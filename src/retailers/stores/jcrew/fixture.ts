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
export const listing = `<html><body><script>{"links":["/p/mens/categories/clothing/tshirts-and-polos/t-shirts/sample-tee/XX101","/p/mens/categories/clothing/tshirts-and-polos/polos/sample-polo/XX202","/p/mens/categories/clothing/tshirts-and-polos/t-shirts/sample-pocket-tee/XX303","/m/mens/categories/clothing/tshirts-and-polos/t-shirts/old-tee/MQ1","/p/mens/categories/clothing/tshirts-and-polos/t-shirts/sample-tee/XX101"]}</script></body></html>`;
