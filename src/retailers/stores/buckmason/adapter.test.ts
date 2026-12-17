import { describe, expect, test } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter, { colourways } from './adapter';
import { collection, hub, pageData, product } from './fixture';

const b = 'https://www.buckmason.com';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (url: string) => {
      calls.push(url);
      if (pages[url] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: new TextEncoder().encode(pages[url]!), fetchedAt: '2026-01-02T00:00:00.000Z' };
    },
  };
};
const at = '2026-01-02T00:00:00.000Z';

describe('Buck Mason', () => {
  test('matches its own hosts only and drops the Markdown suffix', () => {
    expect(adapter.matches(new URL(`${b}/products/a`))).toBe(true);
    expect(adapter.matches(new URL('https://notbuckmason.com/products/a'))).toBe(false);
    expect(adapter.canonical(new URL(`${b}/products/a.md?utm=1`))).toBe(`${b}/products/a`);
  });
  test('reads the Markdown and the garment sheet', async () => {
    const net = fakeNet({ [`${b}/products/navy-test-tee.md`]: product, [`${b}/page-data/products/navy-test-tee/page-data.json`]: pageData });
    const p = adapter.parse(await adapter.read!(net, `${b}/products/navy-test-tee`, {}), `${b}/products/navy-test-tee`, at);
    expect(p).toMatchObject({ title: 'Navy Test Curved Hem Tee', brand: 'Buck Mason', hemType: 'curved', composition: '100% pima cotton' });
    expect(p.variants).toContainEqual(expect.objectContaining({ colour: 'Navy', size: 'L', availability: 'out_of_stock', price: 44 }));
    const chest = p.measurements.find((m) => m.size === 'M' && m.field === 'chest');
    expect(chest).toMatchObject({ originalValue: 20.5, originalUnit: 'in', method: 'flat_retailer', reliability: 'retailer_product' });
    expect(p.bodyRanges).toContainEqual(expect.objectContaining({ size: 'M', measure: 'chest' }));
    expect(net.calls).toHaveLength(2);
  });
  test('ignores a measurement sheet that belongs to another product', async () => {
    const net = fakeNet({ [`${b}/products/other-tee.md`]: product, [`${b}/page-data/products/other-tee/page-data.json`]: pageData });
    const p = adapter.parse(await adapter.read!(net, `${b}/products/other-tee`, {}), `${b}/products/other-tee`, at);
    expect(p.measurements).toEqual([]);
  });
  test('light reads send one request', async () => {
    const net = fakeNet({ [`${b}/products/navy-test-tee.md`]: product });
    await adapter.read!(net, `${b}/products/navy-test-tee`, { light: true });
    expect(net.calls).toHaveLength(1);
  });
  test('a product line page lists colours without claiming stock by size', () => {
    expect(colourways(hub)).toHaveLength(2);
    const p = adapter.parse([{ url: `${b}/products/test-tee`, text: hub, kind: 'page' }], `${b}/products/test-tee`, at);
    expect(p.variants.find((v) => v.colour === 'Navy' && v.size === 'M')!.availability).toBe('unknown');
    expect(p.variants.find((v) => v.colour === 'White')!.availability).toBe('out_of_stock');
  });
  test('a wash called by a code gets the shop\'s color group, and a suit size is read as size and length', () => {
    const url = `${b}/products/d035-test-jean`;
    const md = product.replace('title: "Navy Test Curved Hem Tee"', 'title: "D035 Test Jean"').replace('color: "navy"', 'color: "d035"\ncategory: "Jeans"').replace('- M: in stock', '- 40R: in stock');
    const sheet = { handle: 'd035-test-jean', sizing: { sizing_table_garment: '<table><tr><th>Size</th><th>Waist</th></tr><tr><th>40R</th><td>44</td></tr></table>', measurement_copy_garment: 'Garment dimensions in inches.' },
      product_line: { name: 'Test Jean', colors: { standard: [{ name: 'd035', handle: 'd035-test-jean', group: 'Blues' }] } } };
    const p = adapter.parse([{ url, text: md, kind: 'page' }, { url, text: JSON.stringify({ result: { data: { product: sheet } } }), kind: 'data' }], url, at);
    expect(p).toMatchObject({ title: 'Test Jean', category: 'jeans' });
    expect(p.variants).toContainEqual(expect.objectContaining({ colour: 'Blue (D035)', size: '40', length: 'Regular', availability: 'in_stock' }));
    expect(p.measurements.map((m) => [m.size, m.field, m.cm])).toEqual([['40 Regular', 'trouserWaistband', 55.88]]);
  });
  test('takes half the shoulder off a sleeve measured from the center back, and ignores the sheet of a women\'s piece', () => {
    const url = `${b}/products/test-shirt`;
    const md = product.replace('title: "Navy Test Curved Hem Tee"', 'title: "Test Shirt"\ncategory: "Shirts"');
    const read = (title: string, whole = false) => {
      const sizing = { title, sizing_table_garment: '<table><tr><th>Size</th><th>Chest</th><th>Sleeve Length</th><th>Shoulder to Shoulder</th></tr><tr><th>M</th><td>44</td><td>34</td><td>18</td></tr></table>', measurement_copy_garment: 'Garment dimensions in inches.' };
      return adapter.parse([{ url, text: md, kind: 'page' }, { url, text: JSON.stringify({ result: { data: { [whole ? 'productLine' : 'product']: { handle: 'test-shirt', sizing } } } }), kind: 'data' }], url, at);
    };
    expect(read('Test Shirt').measurements.map((m) => [m.field, m.cm])).toEqual([['chest', 55.88], ['sleeveLength', 63.5], ['shoulder', 45.72]]);
    expect(read('Test Shirt', true).measurements).toEqual(read('Test Shirt').measurements);
    expect(read('Womens Test Shirt').measurements).toEqual([]);
    expect(read('Womens Test Shirt').notes.join(' ')).toMatch(/women's/);
  });
  test('lists men\'s pieces from the page data of the collections', async () => {
    const net: Net = { get: async (url) => ({ url, status: 200, contentType: 'application/json', text: collection, bytes: new Uint8Array(), fetchedAt: at }) };
    const read = (garment: CategoryId) => adapter.lists!.read(net, garment);
    expect(await read('tshirt')).toEqual([{
      url: `${b}/products/navy-test-tee`, title: 'Navy Test Curved Hem Tee', brand: 'Buck Mason', category: 'tshirt', currency: 'USD', text: 'standard fit. Cotton. curved hem',
      imageUrl: 'https://cdn.shopify.com/s/files/1/0123/5065/2473/files/navy-test-tee.jpg?v=1',
      variants: [{ colour: 'Navy', size: 'M', price: 48, availability: 'in_stock' }, { colour: 'Navy', size: 'L', price: 48, availability: 'out_of_stock' }],
    }]);
    expect((await read('jeans')).map((p) => [p.title, p.variants[0]!.colour, p.variants[0]!.price])).toEqual([['Test Jean', 'Blue (D035)', 228]]);
    expect((await read('jacket')).map((p) => [p.title, p.variants[0]!.size, p.variants[0]!.length])).toEqual([['Grey Test Jacket', '40', 'Regular']]);
    expect((await read('trousers')).map((p) => p.title)).toEqual(['Black Test Sweatpant']);
    expect((await read('shirt')).map((p) => p.title)).toEqual(['Oat Felted Field Shirt']);
    expect(await read('knitwear')).toEqual([]);
  });
  test('an unexpected page gives no pieces, and a shop that answers nothing is an error', async () => {
    const odd = (text: string): Net => ({ get: async (url) => ({ url, status: 200, contentType: 'text/html', text, bytes: new Uint8Array(), fetchedAt: at }) });
    for (const text of ['<html>Back soon</html>', 'null', '{"result":{"data":{"collection":null}}}']) expect(await adapter.lists!.read(odd(text), 'tshirt')).toEqual([]);
    await expect(adapter.lists!.read(fakeNet({}), 'tshirt')).rejects.toThrow('No page');
  });
});
