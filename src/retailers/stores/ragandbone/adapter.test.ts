import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { dataProduct, listing, page } from './fixture';

const u = 'https://www.rag-bone.com/p/test-slub-tee-T0001_100.html';
const at = '2026-01-02T00:00:00.000Z';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (url: string) => {
      calls.push(url);
      if (pages[url] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: new TextEncoder().encode(pages[url]!), fetchedAt: at };
    },
  };
};
const read = async (html: string) => adapter.parse(await adapter.read!(fakeNet({ [u]: html }), u, {}), u, at);

describe('rag & bone', () => {
  test('matches only its own hosts and drops the query', () => {
    expect(adapter.matches(new URL(u))).toBe(true);
    expect(adapter.matches(new URL('https://rag-bone.com.evil.example/p/a-T1.html'))).toBe(false);
    expect(adapter.canonical(new URL(`${u}?dwvar_x=1&utm_source=y`))).toBe(u);
  });
  test('reads title, price, composition and stock by size for the open color', async () => {
    const p = await read(page());
    expect(p).toMatchObject({ title: 'Test Slub Tee', brand: 'rag & bone', category: 'tshirt', composition: '100% Cotton' });
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.availability])).toEqual([
      ['Test White', 'S', 98, 'in_stock'], ['Test White', 'M', 98, 'in_stock'], ['Test White', 'L', 98, 'out_of_stock'],
    ]);
  });
  test('the one size the shop measures becomes garment measurements in inches', async () => {
    const p = await read(page());
    const cell = (field: string) => p.measurements.find((m) => m.size === 'M' && m.field === field);
    expect(cell('backLength')).toMatchObject({ originalValue: 27.5, originalUnit: 'in', reliability: 'retailer_product' });
    expect(cell('chest')).toMatchObject({ originalValue: 42, method: 'circumference_halved' });
    expect(p.measurements.some((m) => m.size !== 'M')).toBe(false);
    expect(p.bodyRanges).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/around/);
  });
  test('a chest that can only be a flat width is not halved again, and one that could be either is left out', async () => {
    const sized = async (chest: string) => (await read(page(dataProduct({ fitAndSizing: `&bull; Size Medium: Back length 27.5", chest ${chest}", sweep ${chest}"` })))).measurements.filter((m) => m.field === 'chest').map((m) => [m.originalValue, m.method]);
    expect(await sized('21')).toEqual([[21, 'flat_retailer']]);
    expect(await sized('31')).toEqual([]);
    expect(await sized('42')).toEqual([[42, 'circumference_halved']]);
  });
  test('a sleeve too long for a tee began at the center of the back, and is not compared', async () => {
    const sleeve = async (inches: string) => (await read(page(dataProduct({ fitAndSizing: `&bull; Size Medium: Back length 27.5", chest 42", sleeve length ${inches}"` })))).measurements.find((m) => m.field === 'sleeveLength');
    expect(await sleeve('17.5')).toMatchObject({ originalValue: 17.5, landmark: 'different' });
    expect(await sleeve('8')).toMatchObject({ originalValue: 8, landmark: 'similar' });
    expect(await sleeve('25')).toMatchObject({ originalValue: 25, landmark: 'similar' });
  });
  test('without the data attribute it still gives the price from schema.org and no stock', async () => {
    const p = await read('<html><head><script type="application/ld+json">{"@type":"Product","name":"Test Slub Tee","offers":{"@type":"Offer","priceCurrency":"USD","price":"98.00","availability":"http://schema.org/InStock"}}</script></head></html>');
    expect(p.title).toBe('Test Slub Tee');
    expect(p.variants.every((v) => v.availability !== 'out_of_stock')).toBe(true);
    expect(p.measurements).toEqual([]);
  });
  test('no measurements are made up when the shop gives no sizing line', async () => {
    expect((await read(page(dataProduct({ fitAndSizing: '&bull; Classic fit' })))).measurements).toEqual([]);
  });
  test('a link that is not a product is refused before any request', async () => {
    const net = fakeNet({});
    await expect(adapter.read!(net, 'https://www.rag-bone.com/men/t-shirts', {})).rejects.toThrow();
    expect(net.calls).toEqual([]);
  });
  const tees = 'https://www.rag-bone.com/mens/tshirts/?start=0&sz=40';
  test('lists tees with price, own color and picture, and leaves out other garments', async () => {
    const net = fakeNet({ [tees]: listing });
    const pieces = await adapter.lists!.read(net, 'tshirt');
    expect(pieces.map((p) => p.title)).toEqual(['Test Slub Tee', 'Test Boxy Tee & Co', 'Test Henley']);
    expect(pieces[0]).toMatchObject({ url: 'https://www.rag-bone.com/p/test-T0001_100.html', brand: 'rag & bone', category: 'tshirt', currency: 'USD', imageUrl: 'https://cdn.media.amplience.net/i/rb/T0001_100-A/Test-1?$medium$&fmt=auto' });
    // The hidden "Sold out" line is in every tile, so stock stays unknown.
    expect(pieces[0]!.variants).toEqual([{ colour: 'Test White', size: '', price: 98, availability: 'unknown' }]);
    expect(pieces[1]!.variants).toEqual([{ colour: 'Grey', size: '', price: 1050, availability: 'unknown' }]);
    expect(pieces[2]!.variants).toEqual([{ colour: '', size: '', price: null, availability: 'unknown' }]);
    expect(pieces.every((p) => adapter.canonical(new URL(p.url)) === p.url)).toBe(true);
    expect(net.calls).toEqual([tees]);
  });
  test('gives nothing for an unexpected page, and has no list of shorts', async () => {
    expect(await adapter.lists!.read(fakeNet({ [tees]: page() }), 'tshirt')).toEqual([]);
    expect(adapter.lists!.categories).not.toContain('shorts');
  });
  test('asks nothing more after a refusal, and says so when nothing was read', async () => {
    const calls: string[] = [];
    const net: Net = { get: async (url) => { calls.push(url); throw new FetchProblem('blocked', 'No'); } };
    await expect(adapter.lists!.read(net, 'jacket')).rejects.toThrow('No');
    expect(calls).toHaveLength(1);
  });
});
