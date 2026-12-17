import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import carhartt from './adapter';
import { URL_CAR, dataFile, jackets, page, pants, tops } from './fixture';

const at = '2026-12-17T00:00:00Z';
const net: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: url.includes('jackets') ? jackets : url.includes('pants') ? pants : tops, bytes: new Uint8Array(), fetchedAt: at }) };
const titles = async (garment: Parameters<NonNullable<typeof carhartt.lists>['read']>[1]) => (await carhartt.lists!.read(net, garment)).map((p) => p.title);

describe('carharttreworked', () => {
  it('owns only its own part of carhartt.com', () => {
    expect(carhartt.matches(new URL(URL_CAR))).toBe(true);
    expect(carhartt.matches(new URL('https://www.carhartt.com/product/1'))).toBe(false);
  });
  it('tells the garments apart by the shop\'s tags and the name', async () => {
    expect(await titles('trousers')).toEqual(['Test Twill Dungaree', 'Test Waist Overall']);
    expect(await titles('jeans')).toEqual(['Test Double-Front Denim Dungaree', 'Test Five Pocket Jean']);
    expect(await titles('shorts')).toEqual(['Test 11" Cargo Short']);
    expect(await titles('shirt')).toEqual(['Test LS Plaid Shirt']);
    expect(await titles('knitwear')).toEqual(['Test Crewneck Sweatshirt']);
    expect(await titles('jacket')).toEqual(['Test Duck Jacket', 'Test Vest | Factory Seconds', 'Test Sherpa-Lined Shirt Jac']);
  });
  it('calls returned pieces used, and says nothing of new ones with a flaw', async () => {
    const [jacket, second] = await carhartt.lists!.read(net, 'jacket');
    expect(jacket).toMatchObject({ url: URL_CAR, brand: 'Carhartt', condition: 'used', currency: 'USD' });
    expect(second).not.toHaveProperty('condition');
  });
  it('reads sizes and colors', async () => {
    const first = async (g: 'jacket' | 'trousers' | 'shirt') => (await carhartt.lists!.read(net, g))[0]!.variants[0];
    expect(await first('jacket')).toEqual({ colour: 'Brown', size: 'L', length: 'Regular', price: 70, availability: 'in_stock' });
    expect(await first('trousers')).toMatchObject({ size: '36', length: '34' });
    expect(await first('shirt')).toMatchObject({ size: 'L', length: 'Tall' });
  });
  it('takes the inseam of shorts from the name of the style, and no number for anything else', async () => {
    const chart = async (g: 'shorts' | 'trousers') => (await carhartt.lists!.read(net, g))[0]!.chart;
    expect((await chart('shorts'))?.rows).toEqual([['Size', 'Inseam'], ['34', '11 in']]);
    expect(await chart('trousers')).toBeUndefined();
  });
  it('reads one style from its own page', () => {
    expect(carhartt.parse([{ url: URL_CAR, text: dataFile, kind: 'data' }, { url: URL_CAR, text: page, kind: 'page' }], URL_CAR, at))
      .toMatchObject({ brand: 'Carhartt', category: 'jacket', condition: 'used', variants: [{ size: 'L', length: 'Regular', price: 70, note: 'Condition: Slightly Worn' }] });
  });
});
