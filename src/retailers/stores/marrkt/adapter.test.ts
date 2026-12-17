import { describe, expect, it } from 'vitest';
import { parseChart } from '@/server/import/chart';
import type { Net } from '@/server/net/problem';
import { NOT_LEGS, beforeMeasures, usedSize } from '@/retailers/used/shop';
import marrkt from './adapter';
import { URL_MARRKT, dataFile, denim, home, jeansFile, measured, page, shirts } from './fixture';

const at = '2026-12-17T00:00:00Z';
const netOf = (answers: Record<string, string>, urls: string[] = []): Net => ({
  get: async (url) => {
    urls.push(url);
    const text = Object.entries(answers).find(([part]) => url.includes(part))?.[1] ?? '{"products":[]}';
    return { url, status: 200, contentType: 'application/json', text, bytes: new Uint8Array(), fetchedAt: at };
  },
});
const shop = (currency = 'USD') => ({ '/collections/tops-shirts/': shirts, '/collections/bottoms-denim/': denim, 'marrkt.com/': home(currency) });
const parse = (data = dataFile, html: string | null = page) => marrkt.parse([{ url: URL_MARRKT, text: data, kind: 'data' }, ...(html ? [{ url: URL_MARRKT, text: html, kind: 'page' as const }] : [])], URL_MARRKT, at);

describe('marrkt', () => {
  it('owns its host and gives each piece one address', () => {
    expect(marrkt.matches(new URL(URL_MARRKT))).toBe(true);
    expect(marrkt.matches(new URL('https://marrkt.com.evil.example/products/x'))).toBe(false);
    expect(marrkt.canonical(new URL(`${URL_MARRKT}?variant=11&utm_source=x`))).toBe(URL_MARRKT);
  });
  it('lists what is still there, with the maker, the size, the color and the stated condition', async () => {
    const pieces = await marrkt.lists!.read(netOf(shop()), 'shirt');
    expect(pieces.map((p) => p.title)).toEqual(['Test Flannel Shirt', 'Test Tagged Shirt', 'Test Silent Shirt']);
    expect(pieces[0]).toMatchObject({ url: URL_MARRKT, brand: 'Test Maker', category: 'shirt', currency: 'USD', condition: 'used', composition: '100% Cotton', imageUrl: 'https://cdn.example/marrkt.jpg' });
    expect(pieces[0]!.text).toMatch(/^Condition: Very Good\b/);
    expect(pieces[0]!.variants).toEqual([{ colour: 'Navy', size: 'M', price: 96, availability: 'in_stock' }]);
  });
  it('calls a piece new only with its tags on, and says nothing where the listing says nothing', async () => {
    const [, tagged, silent] = await marrkt.lists!.read(netOf(shop()), 'shirt');
    expect(tagged).toMatchObject({ condition: 'new', variants: [{ colour: 'Green', size: 'L' }] });
    expect(silent).not.toHaveProperty('condition');
  });
  it('takes waist and inseam from the name, where the shop writes what it measured', async () => {
    const pieces = await marrkt.lists!.read(netOf(shop()), 'jeans');
    expect(pieces.map((p) => p.variants[0])).toMatchObject([{ size: '32', length: '30' }, { size: '34' }]);
    expect(pieces[0]!.text).toMatch(/Size on the label: 3\b/);
    expect(pieces[1]!.variants[0]).not.toHaveProperty('length');
  });
  it('brings waist and inseam of the name into the list, with the waist as the whole way around', async () => {
    const [full, plain] = await marrkt.lists!.read(netOf(shop()), 'jeans');
    expect(full!.chart!.rows).toEqual([['Size', 'Waist', 'Inseam'], ['32', '32 in', '30 in']]);
    expect(plain).not.toHaveProperty('chart');
    const { measurements } = parseChart(full!.chart!.rows, { category: 'jeans', context: full!.chart!.about, knownSizes: ['32'], reliability: 'retailer_product' });
    expect(measurements.map((m) => [m.field, m.cm])).toEqual([['trouserWaistband', 40.64], ['inseam', 76.2]]);
  });
  it('files a label that only its maker understands under the letter that the shop gives', async () => {
    const [plain, odd, french] = await marrkt.lists!.read(netOf({ '/collections/tops-': shirts, ...shop() }), 'polo');
    expect([plain, odd, french].map((p) => p!.variants[0]!.size)).toEqual(['M', 'M', 'EU 50']);
    expect(odd!.text).toMatch(/Size on the label: 3\b/);
    expect(plain!.text).not.toMatch(/label/);
  });
  it('gives prices in the money that the shop shows this visitor', async () => {
    expect((await marrkt.lists!.read(netOf(shop('GBP')), 'shirt'))[0]!.currency).toBe('GBP');
    await expect(marrkt.lists!.read(netOf({ ...shop(), 'marrkt.com/': '<html></html>' }), 'shirt')).rejects.toThrow(/currency/);
  });
  it('never passes on who the seller is', async () => {
    expect(JSON.stringify([await marrkt.lists!.read(netOf(shop()), 'shirt'), parse()])).not.toMatch(/Invented Person/);
  });
  it('reads one piece with its condition and what the shop measured', () => {
    const p = parse();
    expect(p).toMatchObject({ title: 'Test Flannel Shirt', brand: 'Test Maker', category: 'shirt', condition: 'used', currency: 'USD', composition: '100% Cotton' });
    expect(p.variants).toEqual([expect.objectContaining({ colour: 'Navy', size: 'M', price: 96, availability: 'in_stock' })]);
    expect(p.measurements.map((m) => [m.field, m.size, m.cm])).toEqual([['chest', 'M', 55.88], ['backLength', 'M', 73.66]]);
    expect(p.sold).toBeUndefined();
  });
  it('reads the table on the page before the words, and passes no inner sleeve off as a sleeve', () => {
    const p = parse(dataFile, measured([['Chest', '21.5'], ['Shoulder', '18.0'], ['Sleeve', '17.5'], ['Length', '28.5']]));
    expect(p.measurements.map((m) => [m.field, m.size, m.cm, m.method])).toEqual([['chest', 'M', 54.61, 'unstated'], ['shoulder', 'M', 45.72, 'unstated'], ['backLength', 'M', 72.39, 'unstated']]);
  });
  it('reads the table of a pair of trousers, where the waist is half of the one in the name', () => {
    const fields = (html: string) => parse(jeansFile, html).measurements.map((m) => [m.field, m.size, m.cm]);
    expect(fields(measured([['Waist', '16.0'], ['Inseam', '30.0'], ['Hem', '7.5'], ['Front rise', '11.0'], ['Thigh', '12.0']]))).toEqual([['trouserWaistband', '32', 40.64], ['inseam', '32', 76.2], ['legOpening', '32', 19.05], ['frontRise', '32', 27.94], ['thigh', '32', 30.48]]);
    expect(fields(page)).toEqual([['trouserWaistband', '32', 40.64], ['inseam', '32', 76.2]]);
  });
  it('marks a piece that is gone as sold', () => {
    expect(parse(dataFile.replace('"available":true', '"available":false'))).toMatchObject({ sold: true, variants: [{ availability: 'out_of_stock' }] });
  });
});

describe('what second-hand shops have in common', () => {
  it('reads a size as each label writes it', () => {
    const read = (label: string) => { const { size, length } = usedSize(label); return length ? `${size}/${length}` : size; };
    const written = ['W36-L34', 'W42 L34', 'W32 L40', '31  30', '32" x  30"', '32x30', 'W36', '25W', 'REG W36', '36.0', '29  9', 'W32 11', 'REG L', 'TALL XL', 'TLL L', 'REG SML', '34-R', 'MR', 'MS', '2XR', '2X', 'XS', 'XXS', 'M/Tall', 'Estimated M', 'LARGE', 'Default Title', 'see tech specs', '17 - 43', 'EU 50', 'L/G', 'M/M', 'XLARGE/X-GRANDE', '4X-Large', 'X3L', '2XLT', 'W35/L30', '33S', '30 L', '48/48', 'M/L', 'NST', 'SLIM FIT'];
    expect(written.map(read)).toEqual(['36/34', '42/34', '32/40', '31/30', '32/30', '32/30', '36', '25', '36/Regular', '36', '29/9', '32/11', 'L/Regular', 'XL/Tall', 'L/Tall', 'S/Regular', '34/Regular', 'M/Regular', 'M/Short', '2XL/Regular', '2XL', 'XS', 'XXS', 'M/Tall', 'M', 'L', '', '', '17 - 43', 'EU 50', 'L', 'M', 'XL', '4XL', '3XL', '2XL/Tall', '35/30', '33/Short', '30/Long', '48', 'M/L', '', '']);
  });
  it('cuts the words where the measurements start, and nowhere else', () => {
    expect(['Fine shirt. Armpit to armpit 20 Length 27', 'Fine shirt. Chest 24.5 / Shoulder 19', 'Fine shirt. Measurements: 20', 'Fine shirt. Waist: 13 in', 'Fine shirt. ptp 20'].map(beforeMeasures)).toEqual(Array(5).fill('Fine shirt.'));
    expect(beforeMeasures('Low Rise 5-Pocket Jean with a long sleeve')).toBe('Low Rise 5-Pocket Jean with a long sleeve');
  });
  it('knows what is no pair of trousers', () => {
    expect(['Denim Bib Overalls', 'Bull Denim Overalls', 'Logo Leggings', 'Half Tights', 'Duck Coverall'].every((t) => NOT_LEGS.test(t))).toBe(true);
    expect(['Waist Overall', 'Cargo Pants'].some((t) => NOT_LEGS.test(t))).toBe(false);
  });
});
