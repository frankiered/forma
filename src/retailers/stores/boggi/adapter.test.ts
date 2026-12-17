import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { chartPage, product, shirts } from './fixture';

const b = 'https://www.boggi.com';
const url = `${b}/en_US/sample-jersey-t-shirt-TST24C000101.html`;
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
const read = async (html = product(), chart = chartPage()) => adapter.parse(await adapter.read!(fakeNet({ [url]: html, [`${b}/en_US/size-chart-tshirt-regular.html`]: chart }), url, {}), url, at);

describe('Boggi Milano', () => {
  test('matches its own hosts only and drops the query', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://boggi.com.example/en_US/a-B1.html'))).toBe(false);
    expect(adapter.canonical(new URL(`${url}?dwvar_TST24C0001_color=NAVY&utm_source=x`))).toBe(url);
  });
  test('a page for another country keeps its own currency and country', () => {
    const p = adapter.parse([{ url, text: product().replaceAll('content="USD"', 'content="EUR"'), kind: 'page' }], url.replace('en_US', 'it_IT'), at);
    expect(p).toMatchObject({ currency: 'EUR', country: 'IT' });
  });
  test('reads title, color, composition, sizes, stock and price from the page', async () => {
    const p = await read();
    expect(p).toMatchObject({ title: 'Sample Jersey T-shirt', brand: 'Boggi Milano', category: 'tshirt', currency: 'USD', country: 'US', composition: '100% cotton' });
    expect(p.variants.map((v) => [v.colour, v.size, v.availability, v.price])).toEqual([
      ['Navy Blue', 'S', 'in_stock', 88], ['Navy Blue', 'M', 'out_of_stock', 88], ['Navy Blue', 'L', 'in_stock', 88],
    ]);
    expect(p.imageUrl).toBe('https://www.boggi.com/images/TST24C000101.jpeg');
  });
  test('the model measurements are not the garment measurements', async () => {
    const p = await read();
    expect(p.measurements.some((m) => m.cm === 94)).toBe(false);
    expect(p.bodyRanges).toEqual([]);
  });
  test('a garment chart given as ranges claims no single measurement and says why', async () => {
    const p = await read();
    expect(p.measurements).toEqual([]);
    expect(p.rejected.some((r) => /range/i.test(r.why))).toBe(true);
  });
  test('a garment chart with single numbers is read as a flat garment chart that covers the whole range', async () => {
    const p = await read(product(), chartPage(false));
    const chest = p.measurements.find((m) => m.size === 'M' && m.field === 'chest');
    expect(chest).toMatchObject({ cm: 54, method: 'flat_retailer', reliability: 'retailer_generic' });
    expect(p.measurements.find((m) => m.size === 'L' && m.field === 'sleeveLength')!.cm).toBe(23);
    expect(p.measurements.some((m) => m.cm === 38 || m.cm === 15)).toBe(false);
    // The long sleeve row belongs to the other cut of the same chart.
    expect(p.measurements.some((m) => m.cm === 66 || m.cm === 63)).toBe(false);
  });
  test('light reads send one request and no chart', async () => {
    const net = fakeNet({ [url]: product() });
    const sources = await adapter.read!(net, url, { light: true });
    expect(net.calls).toHaveLength(1);
    expect(adapter.parse(sources, url, at).measurements).toEqual([]);
  });
  test('only a size chart on the shop itself is followed', async () => {
    const html = product().replace('/en_US/size-chart-tshirt-regular.html', 'https://evil.example/size.html');
    const net = fakeNet({ [url]: html });
    await adapter.read!(net, url, {});
    expect(net.calls).toEqual([url]);
  });
  test('a composition that does not fit the pattern is kept as the shop wrote it', async () => {
    const p = await read(product({ composition: 'Wool 70% Silk 30%' }));
    expect(p.composition).toBe('70% wool, 30% silk');
    expect((await read(product({ composition: 'See label' }))).composition).toBe('See label');
  });
  test('a long sleeve is no unusual cut, a raglan is one', async () => {
    expect((await read(product({ title: 'Long-sleeved Sample T-shirt' }))).cut).toBe('standard');
    expect((await read(product({ title: 'Raglan Sample T-shirt' }))).cut).toBe('unusual');
  });
  const section = (name: string, start = 0) => `${b}/en_US/clothing/${name}/?start=${start}&sz=12&format=page-element`;
  test('the shirt list gives each color as a piece of its own, and leaves a polo out', async () => {
    const net = fakeNet({ [section('casual-shirts')]: shirts });
    const found = await adapter.lists!.read(net, 'shirt');
    expect(found.map((p) => [p.url, p.title, p.variants])).toEqual([
      [`${b}/en_US/sample-oxford-shirt-TST24C000101.html`, 'Sample Oxford Shirt', [{ colour: 'Navy Blue', size: '', price: 88, availability: 'unknown' }]],
      // Another tile puts a name to this color code. Nothing names the third, so it stays empty.
      [`${b}/en_US/sample-oxford-shirt-TST24C000102.html`, 'Sample Oxford Shirt', [{ colour: 'White', size: '', price: 88, availability: 'unknown' }]],
      [`${b}/en_US/sample-oxford-shirt-TST24C000103.html`, 'Sample Oxford Shirt', [{ colour: '', size: '', price: 88, availability: 'unknown' }]],
      [`${b}/en_US/sample-overshirt-TST24C000201.html`, 'Sample Overshirt', [{ colour: 'White', size: '', price: 1188, availability: 'unknown' }]],
    ]);
    expect(found[1]).toMatchObject({ brand: 'Boggi Milano', category: 'shirt', currency: 'USD', imageUrl: 'https://img.example.net/TST24C000102.jpeg' });
    // Two sections are gone, and the third still counts.
    expect(net.calls).toEqual([section('casual-shirts'), section('dress-shirts'), section('overshirts')]);
  });
  test('an unexpected page lists nothing, and a shop without any section says so', async () => {
    expect(await adapter.lists!.read(fakeNet({ [section('bermuda')]: '<html><body><div class="product-tile" data-analytics="{oops"></div></body></html>' }), 'shorts')).toEqual([]);
    await expect(adapter.lists!.read(fakeNet({}), 'shorts')).rejects.toThrow(FetchProblem);
  });
});
