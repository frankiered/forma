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
const html = '<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"};Shopify.country = "US";</script></head><body><h3>Garment measurements, laid flat, in inches</h3><table><tr><th>Size</th><th>Chest</th></tr><tr><td>S</td><td>19</td></tr><tr><td>M</td><td>20</td></tr></table></body></html>';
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
  test('the currency comes from the page, never from a guess', async () => {
    const at = (head: string) => read({ [`${address}.js`]: JSON.stringify(data), [address]: `<html><head>${head}</head></html>` });
    expect(await at('<script>Shopify.currency = {"active":"EUR","rate":"1.0"};\nShopify.country = "FR";</script>')).toMatchObject({ currency: 'EUR', country: 'FR' });
    expect((await at('<meta property="og:price:currency" content="GBP">')).variants[0]).toMatchObject({ price: 48, currency: 'GBP' });
    expect((await at('<script type="application/ld+json">{"@type":"Product","name":"x","offers":{"@type":"Offer","price":48,"priceCurrency":"CAD"}}</script>')).currency).toBe('CAD');
    const silent = await at('');
    expect(silent.variants.map((v) => [v.price, v.currency])).toEqual([[null, ''], [null, ''], [null, '']]);
    expect(silent.notes.join(' ')).toContain('currency');
    expect(silent.evidence.some((e) => e.field === 'price')).toBe(false);
  });
  test('a page from another country’s shop gives no price, because the price file is in other money', async () => {
    const shown = (root: string, url = address) => `<html><head><script>Shopify.currency = {"active":"USD","rate":"1.0"};\nShopify.country = "US";\nShopify.routes = Shopify.routes || {};\nwindow.Shopify.routes.root = "${root}";</script></head><body><h1>${url}</h1></body></html>`;
    const abroad = await read({ [`${address}.js`]: JSON.stringify(data), [address]: shown('/en-us/') });
    expect(abroad.variants.map((v) => v.price)).toEqual([null, null, null]);
    expect(abroad.variants[0]).toMatchObject({ size: 'S', availability: 'in_stock' });
    expect(abroad.notes.join(' ')).toContain('another country');
    expect((await read({ [`${address}.js`]: JSON.stringify(data), [address]: shown('/') })).variants[0]!.price).toBe(48);
    expect((await read({ [`${address}.js`]: JSON.stringify(data), [address]: shown('\\/') })).variants[0]!.price).toBe(48);
    // A shop whose address names the country answers with that country's file.
    const us = 'https://nowhere.example/en-us/products/crew-tee';
    const local = store.parse([{ url: us, kind: 'data', text: JSON.stringify(data) }, { url: us, kind: 'page', text: shown('/en-us/') }], us, at);
    expect(local.variants[0]).toMatchObject({ price: 48, currency: 'USD' });
  });
  test('a number that is not a barcode is not one', async () => {
    const odd = { ...data, variants: [{ ...data.variants[0], barcode: '000000000001' }] };
    expect((await read({ [`${address}.js`]: JSON.stringify(odd), [address]: html })).variants[0]!.gtin).toBeUndefined();
  });
  test('say so when the file is not a product', async () => {
    expect((await read({ [`${address}.js`]: '<html>Maintenance</html>', [address]: '<html></html>' })).title).toBe('');
  });
  test('give each variant its own address for checkout', () => {
    const p = store.parse([{ url: address, kind: 'data', text: JSON.stringify(data) }], address, at);
    expect(p.variants[2]!.url).toBe(`${address}?variant=13`);
  });
});
