import { describe, expect, test } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import type { Net } from '@/server/net/problem';
import adapter from './adapter';
import { conversionPage, guidePage, listing, productJs, productPage } from './fixture';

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
  const guided = (rows: string[][], file = productJs) => adapter.parse([{ url, text: file, kind: 'data' }, { url, text: guidePage(...rows), kind: 'page' }], url, at);
  const cm = (p: ReturnType<typeof guided>, size: string) => Object.fromEntries(p.measurements.filter((m) => m.size === size).map((m) => [m.field, Math.round(m.cm * 10) / 10]));
  test('reads a size guide of the garment, also without a unit and with the sizes at the top', () => {
    const down = guided([['', 'Shoulder', 'Chest', 'Sleeve', 'Back'], ['S', '21', '22', '8', '25'], ['M', '22', '24', '8.5', '26'], ['XL', '25', '27', '9', '28']]);
    expect(cm(down, 'Medium')).toEqual({ shoulder: 55.9, chest: 61, sleeveLength: 21.6, backLength: 66 });
    expect([...new Set(down.measurements.map((m) => m.size))]).toEqual(['Small', 'Medium']);
    expect(down.bodyRanges).toEqual([]);
    expect(cm(guided([['', 'Small', 'Medium'], ['Shoulder', '21', '22'], ['Chest', '22', '24']]), 'Medium')).toEqual({ shoulder: 55.9, chest: 61 });
  });
  test('reads a size guide of the body once, where it stands in inches and in centimeters', () => {
    const p = guided([['', 'Chest "', 'Chest CM', 'Waist CM'], ['Small', '36-38', '91-96', '76-81'], ['Medium', '38-40', '96-102', '81-86']]);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges.filter((b) => b.size === 'Medium').map((b) => [b.measure, b.minCm, b.maxCm])).toEqual([['chest', 96, 102], ['waist', 81, 86]]);
  });
  test('takes nothing from sizes of other countries, or from a range over several styles', () => {
    for (const rows of [[['', 'UK Chest', 'UK Waist', 'Eu/It', 'FR', 'JP'], ['Medium', '38', '34', '48', '40', '3']], [['', 'Chest CM', 'Length CM'], ['Medium', '62 - 64', '71 - 74'], ['Large', '63 - 65', '75 - 76']]]) {
      const p = guided(rows);
      expect([p.measurements, p.bodyRanges]).toEqual([[], []]);
    }
  });
  test('halves the hip of trousers and leaves the hem as it lies', () => {
    const file = productJs.replaceAll('Testmaker Heavy T-Shirt', 'Testmaker Core Pant').replace('T-Shirts', 'Trousers');
    const p = guided([['', 'Asia/UK', 'Waist CM', 'Hip Circumference CM', 'Front Rise CM', 'Inseam CM', 'Hem Width CM'], ['Small', 'M', '70-94', '107', '25.5', '82', '20'], ['Medium', 'L', '76-100', '113', '26.5', '82', '21']], file);
    expect(cm(p, 'Medium')).toEqual({ hip: 56.5, frontRise: 26.5, inseam: 82, legOpening: 21 });
    // A waist of 43 cm for a 32 is half of a garment, never a body.
    expect(guided([['', 'IT', 'Waist "', 'Waist CM'], ['Small', '46', '16-17', '40.5-42'], ['Medium', '48', '17-18', '43-44.5']], file).bodyRanges).toEqual([]);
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
