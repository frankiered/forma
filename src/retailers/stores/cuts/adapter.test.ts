import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { hat, knitButtonUp, listing, pack, product, tee, trouser, vest, zip } from './fixture';

const b = 'https://www.cutsclothing.com';
const at = '2026-01-02T00:00:00.000Z';
const address = `${b}/products/sample-tee-chalk`;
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

describe('Cuts', () => {
  test('matches its own host only and keeps one address per product', () => {
    expect(adapter.matches(new URL(address))).toBe(true);
    expect(adapter.matches(new URL('https://cutsclothing.com.evil.example/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${address}?variant=2&utm_source=x`))).toBe(address);
  });
  test('reads one page: colour, sizes from the stock keeping units, stock, price and fabric', async () => {
    const net = fakeNet({ [address]: product });
    const p = adapter.parse(await adapter.read!(net, address, {}), address, at);
    expect(p).toMatchObject({ retailer: 'cuts', brand: 'Cuts', composition: '62% polyester, 33% cotton, & 5% spandex', category: 'tshirt' });
    expect(p.variants.map((v) => [v.colour, v.size, v.availability, v.price])).toEqual([['Chalk', 'S', 'in_stock', 38], ['Chalk', 'M', 'out_of_stock', 38], ['Chalk', 'XL', 'in_stock', 38], ['Chalk', '', 'in_stock', 38]]);
    expect(p.variants[1]!.url).toBe(`${address}?variant=2`);
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
    expect(net.calls).toHaveLength(1);
  });
  test('says a pack is not a single tee and keeps the listed price', () => {
    const p = adapter.parse([{ url: address, text: pack, kind: 'page' }], address, at);
    expect(p.notes.some((n) => /pack/i.test(n) && /not a single/i.test(n))).toBe(true);
    expect(p.variants[0]!.price).toBe(38);
  });
  test('lists pieces with price, currency, color, size and stock, following the link to the next page', async () => {
    const net = fakeNet({ [`${b}/collections/all-shirts`]: listing([tee, trouser, hat], 'abc=='), [`${b}/collections/all-shirts?direction=next&cursor=abc%3D%3D`]: listing([tee, { ...tee, handle: 'sample-tee-clay' }]) });
    const pieces = await adapter.lists!.read(net, 'tshirt');
    expect(pieces.map((p) => p.url)).toEqual([address, `${b}/products/sample-tee-clay`]);
    expect(pieces[0]).toMatchObject({ title: 'Sample Curve-Hem Tee | Chalk Signature-fit', brand: 'Cuts', category: 'tshirt', currency: 'USD', composition: '62% polyester, 33% cotton, 5% spandex', imageUrl: 'https://cdn.shopify.com/s/files/sample.jpg' });
    expect(pieces[0]!.variants).toEqual([{ colour: 'Chalk', size: 'S', price: 38, availability: 'in_stock' }, { colour: 'Chalk', size: 'XXL', price: 38, availability: 'out_of_stock' }]);
    expect(net.calls).toHaveLength(2);
  });
  test('puts knitted button-ups with shirts, zip necks with knitwear and vests with jackets', async () => {
    const mixed = listing([knitButtonUp, zip, vest, trouser]);
    const net = fakeNet(Object.fromEntries(['mens-button-ups', 'all-outerwear', 'sweatshirts-and-layers', 'mens-sweaters', 'pants-joggers', 'sweatpants'].map((c) => [`${b}/collections/${c}`, mixed])));
    const handles = async (garment: 'shirt' | 'knitwear' | 'jacket') => (await adapter.lists!.read(net, garment)).map((p) => p.url.split('/').pop());
    expect(await handles('shirt')).toEqual(['sample-knit-button-up']);
    expect(await handles('knitwear')).toEqual(['sample-q-zip']);
    expect(await handles('jacket')).toEqual(['sample-vest']);
    expect((await adapter.lists!.read(net, 'trousers'))[0]!.variants[0]).toMatchObject({ size: '32', length: '30' });
  });
  test('an unexpected page gives an empty list', async () => {
    expect(await adapter.lists!.read(fakeNet({ [`${b}/collections/all-shorts`]: '<html><body>Hello</body></html>' }), 'shorts')).toEqual([]);
    expect(await adapter.lists!.read(fakeNet({ [`${b}/collections/all-shorts`]: '<script>x.streamController.enqueue("[1,2");</script>' }), 'shorts')).toEqual([]);
  });
});
