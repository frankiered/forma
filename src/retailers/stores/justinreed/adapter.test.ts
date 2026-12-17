import { describe, expect, it } from 'vitest';
import { parseChart } from '@/server/import/chart';
import type { Net } from '@/server/net/problem';
import justinreed from './adapter';
import { URL_JR, jacketFile, jackets, page, pants, pantsFile, shirts } from './fixture';

const at = '2026-12-17T00:00:00Z';
const net: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: url.includes('/jackets-coats/') ? jackets : url.includes('/shirts/') ? shirts : url.includes('/pants/') ? pants : '{"products":[]}', bytes: new Uint8Array(), fetchedAt: at }) };
const parse = (data: string) => justinreed.parse([{ url: URL_JR, text: data, kind: 'data' }, { url: URL_JR, text: page, kind: 'page' }], URL_JR, at);

describe('justinreed', () => {
  it('owns its host', () => {
    expect(justinreed.matches(new URL(URL_JR))).toBe(true);
    expect(justinreed.matches(new URL('https://notjustinreed.com/products/x'))).toBe(false);
  });
  it('lists men\'s jackets that are still there and leaves the condition open, because the shop does not state it', async () => {
    const pieces = await justinreed.lists!.read(net, 'jacket');
    expect(pieces.map((p) => p.title)).toEqual(['Nylon Bomber', 'Padded Vest']);
    expect(pieces[0]).toMatchObject({ url: URL_JR, brand: 'Test House', category: 'jacket', currency: 'USD', composition: '100% Cotton', variants: [{ colour: 'Blue', size: '50', price: 950, availability: 'in_stock' }] });
    expect(pieces[0]).not.toHaveProperty('condition');
    expect(pieces[1]!.variants[0]!.size).toBe('XL');
  });
  it('keeps the shop\'s measurements out of the words of the list, and brings them as a chart', async () => {
    const [bomber] = await justinreed.lists!.read(net, 'jacket');
    expect(bomber!.text).not.toMatch(/24|pit/i);
    expect(bomber!.chart!.rows).toEqual([['Size', 'Pit to pit', 'Length'], ['50', '24 in', '28 in']]);
    const { measurements } = parseChart(bomber!.chart!.rows, { category: 'jacket', context: bomber!.chart!.about, knownSizes: ['50'], reliability: 'retailer_product' });
    expect(measurements.map((m) => [m.field, m.size, m.cm, m.method])).toEqual([['chest', '50', 60.96, 'flat_retailer'], ['backLength', '50', 71.12, 'flat_retailer']]);
  });
  it('gives each of several sizes its own numbers, and a piece without a label its numbers too', async () => {
    const [several, untagged] = await justinreed.lists!.read(net, 'trousers');
    expect(several!.chart!.rows).toEqual([['Size', 'Waist', 'Inseam'], ['S', '14 in', '29 in'], ['XL', '18 in', '31 in']]);
    expect(untagged).toMatchObject({ brand: 'Carhartt', variants: [{ size: '' }], chart: { rows: [['Size', 'Waist', 'Rise'], ['One size', '17 in', '11 in']] } });
    expect(untagged!.text).toMatch(/No size tag, please refer to measurements/);
  });
  it('tells polos, tees and shirts apart', async () => {
    expect((await justinreed.lists!.read(net, 'shirt')).map((p) => p.title)).toEqual(['Silk Shirt']);
    expect((await justinreed.lists!.read(net, 'polo')).map((p) => p.title)).toEqual(['Zip Polo']);
  });
  it('reads what the shop measured on a jacket', () => {
    const p = parse(jacketFile);
    expect(p).toMatchObject({ category: 'jacket', brand: 'Test House' });
    expect(p.condition).not.toBe('used');
    expect(p.measurements.map((m) => [m.field, m.cm])).toEqual([['chest', 60.96], ['backLength', 71.12], ['shoulder', 48.26], ['sleeveLength', 63.5]]);
  });
  it('files the waist of trousers as the waistband', () => {
    const p = parse(pantsFile);
    expect(p.category).toBe('trousers');
    expect(p.measurements.map((m) => [m.field, m.cm])).toEqual([['trouserWaistband', 40.64], ['frontRise', 27.94], ['inseam', 76.2], ['legOpening', 20.32]]);
  });
});
