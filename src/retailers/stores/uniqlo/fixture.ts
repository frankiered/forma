// Invented data that copies the structure of Uniqlo's product page state and its stock file. Nothing here is real.
const sizes = [['SMA003', '003', 'S'], ['SMA004', '004', 'M'], ['SMA005', '005', 'L']] as const;
const colours = [['COL00', '00', 'OFF WHITE'], ['COL09', '09', 'BLACK'], ['COL03', '03', 'GRAY'], ['COL07', '07', 'GRAY']] as const;
const l2 = (c: string, s: string) => `L${c}${s}`;

export const uniqloPage = (overrides: Record<string, unknown> = {}) => {
  const product = {
    name: 'Demo Crew Neck T-Shirt', productId: 'E900001-000', priceGroup: '00', composition: '100% Cotton<br><br>Imported',
    designDetail: '- Sheer: Not Sheer<br>- Fit: Regular<br>- Pockets: No Pockets', shortDescription: 'Durable cotton. Binding at the collar keeps the neckline in shape.',
    sizeChartUrl: 'https://www.uniqlo.com/us/en/size/900001_size.html', sizeInformation: '',
    prices: { base: { currency: { code: 'USD', symbol: '$' }, value: 19.9 }, promo: null },
    colors: colours.map(([code, displayCode, name]) => ({ code, displayCode, name })),
    sizes: sizes.map(([code, displayCode, name]) => ({ code, displayCode, name })),
    images: { main: { '00': { image: 'https://image.uniqlo.com/UQ/ST3/us/imagesgoods/900001/item/usgoods_00_900001_3x4.jpg' } } },
    representative: { l2Id: l2('00', '003') },
    ...overrides,
  };
  const state = { entity: { pdpEntity: { 'E900001-000-00': { product } } }, sizeChart: {} };
  return `<html><head><title>Demo Crew Neck T-Shirt | UNIQLO US</title></head><body><div>Function details</div><script>\n  window.__PRELOADED_STATE__ = ${JSON.stringify(state)};\n</script></body></html>`;
};

/** Stock and price by size, as the shop's own stock file lists them. Black M is sold out. */
export const uniqloStock = (stockStatus: (colour: string, size: string) => string = (c, s) => (c === '09' && s === '004' ? 'STOCK_OUT' : 'IN_STOCK')) => {
  const items = colours.flatMap(([, c]) => sizes.map(([, s]) => ({ color: { displayCode: c }, size: { displayCode: s }, l2Id: l2(c, s) })));
  return JSON.stringify({
    status: 'ok',
    result: {
      l2s: items,
      stocks: Object.fromEntries(items.map((i) => [i.l2Id, { statusCode: stockStatus(i.color.displayCode, i.size.displayCode), quantity: 3 }])),
      prices: Object.fromEntries(items.map((i) => [i.l2Id, { base: { currency: { code: 'USD' }, value: i.color.displayCode === '09' ? 24.9 : 19.9 }, promo: null }])),
    },
  });
};
