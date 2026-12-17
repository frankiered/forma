import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { empty, listing, page } from './fixture';

const b = 'https://bananarepublic.gap.com';
const at = '2026-01-02T00:00:00.000Z';
const address = `${b}/browse/product.do?pid=900001001`;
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

describe('Banana Republic', () => {
  test('matches only its own subdomain, never other gap.com shops', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://oldnavy.gap.com/browse/product.do?pid=1'))).toBe(false);
    expect(adapter.matches(new URL('https://www.gap.com/browse/product.do?pid=1'))).toBe(false);
    expect(adapter.matches(new URL('https://bananarepublic.gap.com.evil.example/browse/product.do?pid=1'))).toBe(false);
  });
  test('keeps only the product id in the address', () => {
    expect(adapter.canonical(new URL(`${address}&vid=1&pcid=13846&cid=3057768`))).toBe(address);
  });
  test('reads colors, sizes, stock and price of its own style from one request', async () => {
    const net = fakeNet({ [address]: page });
    const p = adapter.parse(await adapter.read!(net, address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'bananarepublic', title: 'Sample Soft T-Shirt', brand: 'Banana Republic', category: 'tshirt', composition: '100% cotton', hemType: 'straight' });
    expect(p.variants.map((v) => [v.colour, v.size, v.length, v.availability, v.price])).toEqual([
      ['Optic White', 'S', undefined, 'in_stock', 50], ['Optic White', 'M', undefined, 'out_of_stock', 50], ['Optic White', 'L', 'Tall', 'in_stock', 55], ['Navy Blue', 'S', undefined, 'in_stock', 50],
    ]);
    expect(p.variants[3]!.url).toBe(`${b}/browse/product.do?pid=900001011`);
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
  const men = `${b}/browse/men`;
  const tees = [`${men}/t-shirts?cid=80117`, `${men}/t-shirts/long-sleeve-t-shirts?cid=80117&style=5439`, `${men}/t-shirts/crew-neck-t-shirts?cid=80117&style=3018745`];
  test('lists tees with price, color, stock and picture, one piece for each style number, and leaves out polos and suits', async () => {
    const net = fakeNet({ [tees[0]!]: listing(), [tees[2]!]: listing() });
    const pieces = await adapter.lists!.read(net, 'tshirt');
    expect(pieces.map((p) => [p.title, p.url])).toEqual([
      ['Sample Soft T-Shirt', address], ['Sample Soft T-Shirt', `${b}/browse/product.do?pid=900007002`], ['Sample Henley', `${b}/browse/product.do?pid=900003002`],
    ]);
    expect(pieces[0]).toMatchObject({ brand: 'Banana Republic', category: 'tshirt', currency: 'USD', imageUrl: 'https://content.gapinc.com/b/0001/001/011/cn2.png?width=491' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'Navy Blue', size: '', price: 50, availability: 'in_stock' }, { colour: 'Optic White', size: '', price: 39.99, availability: 'out_of_stock' }]);
    expect(pieces[0]!.pictures).toEqual([{ colour: 'Navy Blue', imageUrl: 'https://content.gapinc.com/b/0001/001/011/cn2.png?width=491' }, { colour: 'Optic White', imageUrl: 'https://content.gapinc.com/b/0001/001/001/cn2.png?width=491' }]);
    expect(pieces[1]!.variants[0]!.colour).toBe('Forest "Deep" Green');
    expect(pieces[1]!.pictures).toBeUndefined();
    expect(pieces[2]!.variants).toEqual([{ colour: 'Black', size: '', price: null, availability: 'unknown' }]);
    expect(pieces.every((p) => adapter.canonical(new URL(p.url)) === p.url)).toBe(true);
    // The second list is gone here, and the third was still read.
    expect(net.calls).toEqual(tees);
  });
  test('gives nothing for an unexpected page or for another market', async () => {
    const all = (text: string) => fakeNet(Object.fromEntries(tees.map((u) => [u, text])));
    expect(await adapter.lists!.read(all(empty), 'tshirt')).toEqual([]);
    expect(await adapter.lists!.read(all(listing('ca')), 'tshirt')).toEqual([]);
  });
  test('asks nothing more after a refusal, and says so when nothing was read', async () => {
    const calls: string[] = [];
    const net: Net = { get: async (url) => { calls.push(url); throw new FetchProblem('blocked', 'No'); } };
    await expect(adapter.lists!.read(net, 'tshirt')).rejects.toThrow('No');
    expect(calls).toHaveLength(1);
  });
});
