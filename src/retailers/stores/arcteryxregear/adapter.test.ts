import { describe, expect, it } from 'vitest';
import type { Net } from '@/server/net/problem';
import arcteryx from './adapter';
import { URL_ARC, dataFile, fleece, page, pants, shells, tops } from './fixture';

const at = '2026-12-17T00:00:00Z';
const answers: [string, string][] = [['shell-jackets', shells], ['fleece', fleece], ['shirts-tops', tops], ['/pants/', pants]];
const net: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: answers.find(([part]) => url.includes(part))?.[1] ?? '{"products":[]}', bytes: new Uint8Array(), fetchedAt: at }) };
const titles = async (garment: Parameters<NonNullable<typeof arcteryx.lists>['read']>[1]) => (await arcteryx.lists!.read(net, garment)).map((p) => p.title);

describe('arcteryxregear', () => {
  it('owns only its own part of arcteryx.com', () => {
    expect(arcteryx.matches(new URL(URL_ARC))).toBe(true);
    expect(arcteryx.matches(new URL('https://arcteryx.com/us/en/shop/mens/beta'))).toBe(false);
  });
  it('lists men\'s jackets only, with the brand\'s color and the plain one', async () => {
    const pieces = await arcteryx.lists!.read(net, 'jacket');
    expect(pieces.map((p) => p.title)).toEqual(["Testa Jacket Men's", "Testo Jacket Men's"]);
    expect(pieces[0]).toMatchObject({ url: URL_ARC, brand: "Arc'teryx", condition: 'used', currency: 'USD', variants: [{ colour: 'Night Sea (Blue)', size: 'M', price: 120, availability: 'in_stock' }] });
  });
  it('tells tees, shirts, polos and fleece apart, and leaves out what is not clear', async () => {
    expect(await titles('tshirt')).toEqual(["Testu Crew Neck Shirt SS Men's"]);
    expect(await titles('shirt')).toEqual(["Testu Shirt LS Men's"]);
    expect(await titles('polo')).toEqual(["Testu Polo Shirt Men's"]);
    expect(await titles('knitwear')).toEqual(["Testo Hoody Men's"]);
  });
  it('leaves out bibs and reads a size with its leg length', async () => {
    const pieces = await arcteryx.lists!.read(net, 'trousers');
    expect(pieces).toHaveLength(1);
    expect(pieces[0]!.variants[0]).toMatchObject({ size: '33', length: 'Regular' });
  });
  it('reads one style from its own page', () => {
    expect(arcteryx.parse([{ url: URL_ARC, text: dataFile, kind: 'data' }, { url: URL_ARC, text: page, kind: 'page' }], URL_ARC, at))
      .toMatchObject({ brand: "Arc'teryx", category: 'jacket', condition: 'used', variants: [{ size: 'M', price: 120, note: 'Condition: Excellent' }] });
  });
});
