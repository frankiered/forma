import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter, { colourways } from './adapter';
import { hub, listing, pageData, product } from './fixture';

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
  test('discover reads the tee listing and only available colours of our own links', async () => {
    const net = fakeNet({ [`${b}/mens/tops/tees.md`]: listing, [`${b}/products/test-tee.md`]: hub, [`${b}/products/boxy-heavy-tee.md`]: hub });
    const found = await adapter.discover!(net, parseRequest('curved hem tee'));
    expect(found.every((c) => c.url.startsWith(`${b}/products/`))).toBe(true);
    expect(found[0]).toMatchObject({ url: `${b}/products/navy-test-tee` });
    expect(found.some((c) => /white/i.test(c.title))).toBe(false);
    expect(net.calls.every((u) => u.startsWith(b))).toBe(true);
  });
});
