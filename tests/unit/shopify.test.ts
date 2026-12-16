import { describe, expect, test } from 'vitest';
import { shopifyStore } from '@/retailers/shopify';
import { FetchProblem, type Net } from '@/server/net/problem';

const at = '2026-01-02T00:00:00.000Z';
const data = {
  title: 'Synthetic Crew Tee', handle: 'crew-tee', vendor: 'Nowhere', type: 'T-Shirts', description: '<p>100% cotton. Straight hem.</p>', images: ['//cdn.shopify.com/a.jpg', '//cdn.shopify.com/b.jpg'],
  options: [{ name: 'Color', position: 1, values: ['Navy', 'White'] }, { name: 'Size', position: 2, values: ['S', 'M'] }],
  variants: [
    { id: 11, option1: 'Navy', option2: 'S', price: 4800, available: true, barcode: '0012345678905' },
    { id: 12, option1: 'Navy', option2: 'M', price: 4800, available: false, barcode: null },
    { id: 13, option1: 'White', option2: 'M', price: 3999, available: true, barcode: '' },
  ],
};
const html = '<html><body><h3>Garment measurements, laid flat, in inches</h3><table><tr><th>Size</th><th>Chest</th></tr><tr><td>S</td><td>19</td></tr><tr><td>M</td><td>20</td></tr></table></body></html>';
const store = shopifyStore({ id: 'nowhere', label: 'Nowhere', host: 'nowhere.example' });
const net = (pages: Record<string, string>): Net => ({
  get: async (url) => {
    if (!(url in pages)) throw new FetchProblem('not_found', 'No page');
    return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: new Uint8Array(), fetchedAt: at };
  },
});
const address = 'https://nowhere.example/products/crew-tee';
const read = async (pages: Record<string, string>) => store.parse(await store.read!(net(pages), address, {}), address, at);

describe('Shopify stores', () => {
  test('give one address per product and remember the variant a link points at', () => {
    expect(store.canonical(new URL('https://www.nowhere.example/collections/new/products/crew-tee?variant=12&utm_source=x#y'))).toBe('https://www.nowhere.example/products/crew-tee');
    const p = store.parse([{ url: address, kind: 'data', text: JSON.stringify(data) }], address, at);
    expect(store.chosen!(new URL(`${address}?variant=12`), p)).toEqual({ colour: 'Navy', size: 'M' });
    expect(store.chosen!(new URL(`${address}?variant=99`), p)).toBeNull();
  });
  test('read colors, sizes, prices, stock and the flat chart', async () => {
    const p = await read({ [`${address}.js`]: JSON.stringify(data), [address]: html });
    expect(p).toMatchObject({ retailer: 'nowhere', title: 'Synthetic Crew Tee', brand: 'Nowhere', composition: '100% cotton', hemType: 'straight', currency: 'USD', images: ['https://cdn.shopify.com/a.jpg', 'https://cdn.shopify.com/b.jpg'] });
    expect(p.variants).toHaveLength(3);
    expect(p.variants[0]).toMatchObject({ colour: 'Navy', size: 'S', price: 48, availability: 'in_stock', gtin: '0012345678905' });
    expect(p.variants[1]).toMatchObject({ size: 'M', availability: 'out_of_stock' });
    expect(p.variants[1]!.gtin).toBeUndefined();
    expect(p.measurements.map((m) => [m.size, m.field, m.cm])).toEqual([['S', 'chest', 48.26], ['M', 'chest', 50.8]]);
  });
  test('still give the product when the page itself cannot be read', async () => {
    expect((await read({ [`${address}.js`]: JSON.stringify(data) })).variants).toHaveLength(3);
  });
  test('say so when the file is not a product', async () => {
    expect((await read({ [`${address}.js`]: '<html>Maintenance</html>', [address]: '<html></html>' })).title).toBe('');
  });
  test('give each variant its own address for checkout', () => {
    const p = store.parse([{ url: address, kind: 'data', text: JSON.stringify(data) }], address, at);
    expect(p.variants[2]!.url).toBe(`${address}?variant=13`);
  });
});
