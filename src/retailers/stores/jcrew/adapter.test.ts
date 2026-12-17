import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { empty, fitsPage, hollow, listing, page } from './fixture';

const b = 'https://www.jcrew.com';
const at = '2026-01-02T00:00:00.000Z';
const address = `${b}/p/mens/categories/clothing/tshirts-and-polos/t-shirts/sample-tee/XX101`;
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (url: string) => {
      calls.push(url);
      if (pages[url] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: new Uint8Array(), fetchedAt: at };
    },
  };
};

describe('J.Crew', () => {
  test('matches its own host only and drops the query', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://jcrew.com.evil.example/p/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${address}?colorProductCode=XX101&color_name=navy&fit=Classic`))).toBe(address);
  });
  test('reads colors, sizes, stock and price from one request, and keeps Tall as a length', async () => {
    const net = fakeNet({ [address]: page });
    const p = adapter.parse(await adapter.read!(net, address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'jcrew', title: 'Sample Tee', brand: 'J.Crew', category: 'tshirt', composition: '100% cotton', hemType: 'straight' });
    expect(p.variants.map((v) => [v.colour, v.size, v.length, v.availability, v.price, v.colourCode])).toEqual([
      ['White', 'M', undefined, 'in_stock', 36.5, 'WT0002'], ['White', 'L', undefined, 'out_of_stock', 36.5, 'WT0002'],
      ['White', 'M', 'Tall', 'in_stock', 36.5, 'WT0002'], ['Deep Navy', 'M', undefined, 'in_stock', 36.5, 'NA6445'],
    ]);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
    expect(p.notes.some((n) => /size chart/i.test(n))).toBe(true);
    expect(net.calls).toHaveLength(1);
  });
  test('claims nothing from a page without product data', () => {
    const p = adapter.parse([{ url: address, text: empty, kind: 'page' }], address, at);
    expect(p.title).toBe('');
    expect(p.variants).toEqual([]);
  });
  test('a page for several fits gives the fit of its own address, and nothing for an address it does not name', () => {
    const read = (slug: string) => {
      const url = `${b}/m/mens/categories/clothing/tshirts-and-polos/t-shirts/${slug}/MP001`;
      return adapter.parse([{ url, text: fitsPage, kind: 'page' }], url, at);
    };
    expect(read('slim-sample-tee').title).toBe('Slim Sample Tee');
    expect(read('sample-tee').title).toBe('Sample Tee');
    expect(read('other-tee')).toMatchObject({ title: '', variants: [] });
  });
  const tees = `${b}/plp/mens/categories/clothing/tshirts-and-polos?Npge=1&Nrpp=120`;
  const fresh = `${b}/plp/mens/features/new-arrivals?Npge=1&Nrpp=120`;
  test('lists tees with price, stock by color and picture, joins the tiles of one piece, and leaves out other garments', async () => {
    const net = fakeNet({ [tees]: listing(), [fresh]: listing() });
    const pieces = await adapter.lists!.read(net, 'tshirt');
    expect(pieces.map((p) => p.title)).toEqual(['Sample tee & friends', 'Sample cotton henley']);
    expect(pieces[0]).toMatchObject({
      url: `${b}/p/mens/categories/clothing/tshirts-and-polos/t-shirts/xx101/XX101`, brand: 'J.Crew', category: 'tshirt', currency: 'USD', text: 'Classic fit', imageUrl: `${b}/s7-img-facade/XX101_WT0002_m?wid=420&hei=420`,
    });
    expect(pieces[0]!.variants).toEqual([{ colour: 'White', size: '', price: 36.5, availability: 'in_stock' }, { colour: 'Deep Navy', size: '', price: 36.5, availability: 'out_of_stock' }]);
    expect(pieces[0]!.pictures).toEqual([{ colour: 'White', imageUrl: `${b}/s7-img-facade/XX101_WT0002_m?wid=420&hei=420` }, { colour: 'Deep Navy', imageUrl: `${b}/s7-img-facade/XX101_NA6445_m?wid=420&hei=420` }]);
    expect(pieces[1]!.pictures).toBeUndefined();
    // "Select colors" cost less, and the page does not say which.
    expect(pieces[1]!.variants).toEqual([{ colour: 'White', size: '', price: null, availability: 'unknown' }]);
    expect(pieces.every((p) => adapter.canonical(new URL(p.url)) === p.url)).toBe(true);
    expect(net.calls).toEqual([tees, fresh]);
  });
  test('takes the second source when the shop sends the first list without its products', async () => {
    expect(await adapter.lists!.read(fakeNet({ [tees]: hollow, [fresh]: listing() }), 'tshirt')).toHaveLength(2);
  });
  test('gives nothing for an unexpected page or for prices in another currency', async () => {
    for (const text of [empty, page, hollow, listing('standard_cad')]) expect(await adapter.lists!.read(fakeNet({ [tees]: text }), 'tshirt')).toEqual([]);
  });
  test('keeps what the first list gave when the second is refused, and says so when nothing was read', async () => {
    const net: Net = { get: async (url, o) => { if (url !== tees) throw new FetchProblem('blocked', 'No'); return fakeNet({ [tees]: listing() }).get(url, o); } };
    expect((await adapter.lists!.read(net, 'polo')).map((p) => p.title)).toEqual(['Sample polo shirt']);
    await expect(adapter.lists!.read(net, 'jeans')).rejects.toThrow('No');
  });
});
