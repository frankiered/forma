import { describe, expect, test } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import type { Net } from '@/server/net/problem';
import adapter from './adapter';
import { conversionPage, listing, productJs, productPage } from './fixture';

const url = 'https://www.endclothing.com/en-us/products/testmaker-heavy-t-shirt-tm001-blk';
const at = '2026-01-02T00:00:00.000Z';
const shop = (text: string): Net => ({ get: async (u) => ({ url: u, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at }) });

describe('END. Clothing', () => {
  test('matches its host and keeps the maker apart from the shop', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://endclothing.com.evil.example/products/a'))).toBe(false);
    // The address without the folder answers in pounds, so every address goes to the US one.
    for (const path of ['/en-us/products/abc?variant=1', '/products/abc.js', '/en-gb/products/abc']) expect(adapter.canonical(new URL(`https://www.endclothing.com${path}`))).toBe('https://www.endclothing.com/en-us/products/abc');
  });
  test('reads variants, price in dollars, barcode and the maker as brand', () => {
    const p = adapter.parse([{ url, text: productJs, kind: 'data' }, { url, text: productPage, kind: 'page' }], url, at);
    expect(p).toMatchObject({ retailer: 'endclothing', brand: 'Testmaker', title: 'Testmaker Heavy T-Shirt', category: 'tshirt', composition: '100% cotton' });
    expect(p.styleCode).toBe('TM001-BLK');
    expect(p.variants.map((v) => [v.size, v.availability, v.price])).toEqual([['Small', 'in_stock', 59], ['Medium', 'out_of_stock', 59], ['Large', 'in_stock', 59]]);
    expect(p.variants[0]!.gtin).toBe('0000000000017');
  });
  test('reads the garment table and not the model height', () => {
    const p = adapter.parse([{ url, text: productJs, kind: 'data' }, { url, text: productPage, kind: 'page' }], url, at);
    expect(p.measurements.find((m) => m.size === 'Medium' && m.field === 'chest')).toMatchObject({ cm: 54 });
    expect(p.measurements.some((m) => m.cm === 185)).toBe(false);
  });
  test('takes the maker style code only when the page labels it, and does not read a size conversion as measurements', () => {
    const p = adapter.parse([{ url, text: productJs, kind: 'data' }, { url, text: conversionPage, kind: 'page' }], url, at);
    expect(p.styleCode).toBe('TM001-BLK');
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).not.toMatch(/inches or centimeters/);
    expect(p.notes.join(' ')).toMatch(/converts size labels/);
  });
  test('lists men\'s pieces by the shop\'s own groups and not by the name of the maker', async () => {
    const calls: string[] = [];
    const read = (garment: CategoryId) => adapter.lists!.read({ get: (u, o) => { calls.push(u); return shop(listing).get(u, o); } }, garment);
    const tees = await read('tshirt');
    expect(tees).toHaveLength(1);
    expect(tees[0]).toMatchObject({ url, title: 'Testmaker Heavy T-Shirt', brand: 'Testmaker', currency: 'USD', composition: '100% cotton' });
    expect(tees[0]!.variants).toEqual([['X-Small', 'in_stock'], ['Large', 'out_of_stock'], ['XL', 'in_stock']].map(([size, availability]) => ({ colour: 'Washed Black', size, price: 59, availability })));
    expect(calls.every((u) => u.startsWith('https://www.endclothing.com/en-us/collections/'))).toBe(true);
    expect((await read('knitwear')).map((p) => [p.brand, p.variants[0]!.size])).toEqual([['Polo Testers', 'S']]);
    expect((await read('polo')).map((p) => p.title)).toEqual(['Testmaker Knit Polo']);
    expect((await read('trousers')).map((p) => p.variants.map((v) => [v.size, v.length]))).toEqual([[['28', '32'], ['30', undefined], ['32', '34']]]);
    expect((await read('shirt')).map((p) => [p.title, p.variants[0]!.size])).toEqual([['Testmaker Check Overshirt', 'IT 46']]);
    expect((await read('jacket')).map((p) => [p.title, p.variants[0]!.size])).toEqual([['Testmaker Wax Jacket', 'Medium']]);
    expect(await read('jeans')).toEqual([]);
  });
  test('reads the color from the end of the stock number, and leaves out what the short spelling does not settle', async () => {
    const coded = (code: string) => JSON.stringify({ products: [{ ...(JSON.parse(listing) as { products: object[] }).products[0]!, variants: [{ option1: 'Small', price: '59.00', available: true, sku: `AC12345-Small-${code}` }] }] });
    const read = async (code: string) => (await adapter.lists!.read(shop(coded(code)), 'tshirt'))[0]!.variants[0]!.colour;
    const seen = { AuroraInk: 'Aurora Ink', DarkNavy: 'Dark Navy', 'Off-White': 'Off White', 'Blck&Wht': 'Black & White', DrkNvyHvyS: 'Dark Navy', LghtOlv: 'Light Olive', 'HthrGry&Bl': 'Heather Grey', BlDrkUsdWs: 'Blue', SltSplttr: '', BlackFores: 'Black' };
    for (const [code, colour] of Object.entries(seen)) expect([code, await read(code)]).toEqual([code, colour]);
  });
  test('takes the color the page shows over the stock number', () => {
    const named = productPage.replace('<p>Style Code', '<span class="label" data-product-labels-el="name"\n  data-default="Aurora Ink">Aurora Ink</span><p>Style Code');
    const p = adapter.parse([{ url, text: productJs, kind: 'data' }, { url, text: named, kind: 'page' }], url, at);
    expect(new Set(p.variants.map((v) => v.colour))).toEqual(new Set(['Aurora Ink']));
  });
  test('a page in place of the list is no list', async () => {
    await expect(adapter.lists!.read(shop('<html>Back soon</html>'), 'tshirt')).rejects.toThrow(/could not be understood/);
  });
});
