import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { chartItem, page, section } from './fixture';

const url = 'https://lucafaloni.com/en/us/shop/sample-tee';
const at = '2026-01-02T00:00:00.000Z';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (address: string) => {
      calls.push(address);
      if (pages[address] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url: address, status: 200, contentType: 'text/html', text: pages[address]!, bytes: new TextEncoder().encode(pages[address]!), fetchedAt: at };
    },
  };
};
const parse = (html: string) => adapter.parse([{ url, text: html, kind: 'page' }], url, at);

describe('Luca Faloni', () => {
  test('matches its own hosts only and keeps one address per product on the US storefront', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://www.lucafaloni.com/en/us/shop/a'))).toBe(true);
    expect(adapter.matches(new URL('https://lucafaloni.com.example/shop/a'))).toBe(false);
    expect(adapter.canonical(new URL('https://www.lucafaloni.com/en/us/shop/sample-tee?utm_source=x#top'))).toBe(url);
    expect(adapter.canonical(new URL('https://lucafaloni.com/shop/sample-tee'))).toBe(url);
    expect(adapter.canonical(new URL('https://lucafaloni.com/en/gb/shop/sample-tee'))).toBe(url);
  });
  test('reads one page request', async () => {
    const net = fakeNet({ [url]: page() });
    const sources = await adapter.read!(net, url, {});
    expect(net.calls).toEqual([url]);
    expect(sources).toHaveLength(1);
  });
  test('reads title, brand, color, price, picture and category from the schema.org data', () => {
    const p = parse(page());
    expect(p).toMatchObject({ title: 'T-Shirt - White', brand: 'Luca Faloni', category: 'tshirt', currency: 'USD', country: 'US', hemType: 'curved' });
    expect(p.images).toEqual(['https://shop-images.example.net/a-full.jpg', 'https://shop-images.example.net/b-full.jpg']);
  });
  test('reads sizes, stock and barcodes from the page data', () => {
    const p = parse(page());
    expect(p.variants.map((v) => [v.size, v.availability, v.gtin])).toEqual([
      ['S', 'in_stock', '4000000000006'], ['M', 'in_stock', '4000000000013'], ['L', 'out_of_stock', '4000000000020'], ['XXL', 'in_stock', '4000000000037'],
    ]);
    expect(p.variants.every((v) => v.colour === 'White' && v.price === 165)).toBe(true);
  });
  test('an unknown stock word is unknown, not in stock', () => {
    expect(parse(page({ stock: ['yes', 'few', 'no', 'yes'] })).variants.map((v) => v.availability)).toEqual(['in_stock', 'unknown', 'out_of_stock', 'in_stock']);
  });
  test('composition comes from the bullet that names each fibre, not from the loose sentence', () => {
    expect(parse(page()).composition).toBe('85% cotton, 15% cashmere');
    expect(parse(page({ composition: 'Italian cotton (85%) &amp; cashmere (10%)' })).composition).toBe('');
    expect(parse(page()).evidence.find((e) => e.field === 'composition')!.value).not.toBe('15% cashmere');
  });
  test('the garment chart of the product\'s own guide is read in cm, flat, as a chart for the whole range, and 2XL is the same size as XXL', () => {
    const p = parse(page());
    const chest = p.measurements.find((m) => m.size === 'M' && m.field === 'chest');
    expect(chest).toMatchObject({ cm: 52, originalUnit: 'cm', method: 'flat_retailer', reliability: 'retailer_generic' });
    expect(p.measurements.find((m) => m.size === 'XXL' && m.field === 'shoulder')!.cm).toBe(45);
    expect(p.measurements.find((m) => m.size === 'S' && m.field === 'sleeveLength')!.cm).toBe(20);
    // The shop's drawing takes the length on the back, from the collar.
    expect(p.measurements.find((m) => m.size === 'M' && m.field === 'backLength')!.cm).toBe(70);
    expect(p.measurements.some((m) => m.field === 'frontLength')).toBe(false);
    expect(p.bodyRanges).toEqual([]);
  });
  test('a chart that belongs to another size guide is not used', () => {
    const p = parse(page({ guideUid: 'polos-guide' }));
    expect(p.measurements).toEqual([]);
  });
  test('the chart is picked by the product\'s guide name when several guides are on the page', () => {
    const other = chartItem('knit-guide', { rows: [{ _uid: 'x', body: [{ _uid: 'x', value: 'Half Chest', component: '_table_col' }, { _uid: 'x', value: '60', component: '_table_col' }], component: '_table_row' }], heads: [['S', '1', '1']] });
    const p = parse(page({ guides: [other, chartItem('tees-guide')] }));
    expect(p.measurements.find((m) => m.size === 'S' && m.field === 'chest')!.cm).toBe(50);
  });
  test('a page without page data claims sizes from nowhere', () => {
    const p = parse(page({ noItems: true }));
    expect(p.title).toBe('T-Shirt - White');
    expect(p.variants.every((v) => v.size === '')).toBe(true);
    expect(p.measurements).toEqual([]);
  });
  const shop = 'https://lucafaloni.com/en/us/shop';
  test('the tee list gives every color, with sizes and stock for the one in front', async () => {
    const net = fakeNet({ [`${shop}/t-shirts`]: section });
    const found = await adapter.lists!.read(net, 'tshirt');
    // Colors the shop has withdrawn, named "OFFLINE" or kept in its hidden category, are left out. So is the polo.
    expect(found.map((p) => p.url)).toEqual([`${shop}/white-sample-t-shirt`, `${shop}/sky-blue-sample-t-shirt`]);
    expect(found[0]).toEqual({
      url: `${shop}/white-sample-t-shirt`, title: 'Linen Jersey T-Shirt', brand: 'Luca Faloni', category: 'tshirt', currency: 'USD', composition: 'Linen Jersey', imageUrl: 'https://shop-images.example.net/white-sample-t-shirt.jpg',
      variants: [{ colour: 'White', price: 165, size: 'S', availability: 'in_stock' }, { colour: 'White', price: 165, size: 'M', availability: 'out_of_stock' }],
    });
    expect(found[1]!.variants).toEqual([{ colour: 'Sky Blue', price: 165, size: '', availability: 'unknown' }]);
    expect(net.calls).toHaveLength(1);
  });
  test('an unexpected page lists nothing, and a missing section does not cost the others', async () => {
    expect(await adapter.lists!.read(fakeNet({ [`${shop}/polos`]: '<html><body>Back soon</body></html>' }), 'polo')).toEqual([]);
    expect((await adapter.lists!.read(fakeNet({ [`${shop}/zip-layers`]: '<html></html>' }), 'knitwear'))).toEqual([]);
    await expect(adapter.lists!.read(fakeNet({}), 'shirt')).rejects.toThrow(FetchProblem);
  });
});
