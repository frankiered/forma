import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { denim, page, polosAndTees } from './fixture';

const t = 'https://www.tomfordfashion.com/en-us/test-cotton-crew-neck/TTT001-AAA002-WAB.html';
const at = '2026-01-02T00:00:00.000Z';
const parse = (html: string) => adapter.parse([{ url: t, text: html, kind: 'page' }], t, at);

const listNet = (pages: Record<string, string | FetchProblem>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (address) => {
      calls.push(address);
      const answer = pages[address] ?? new FetchProblem('not_found', 'No page');
      if (answer instanceof FetchProblem) throw answer;
      return { url: address, status: 200, contentType: 'text/html', text: answer, bytes: new Uint8Array(), fetchedAt: at };
    },
  };
};

describe('Tom Ford', () => {
  test('matches its own hosts and drops variation parameters', () => {
    expect(adapter.matches(new URL(t))).toBe(true);
    expect(adapter.matches(new URL('https://tomfordfashion.com.example.test/x'))).toBe(false);
    expect(adapter.canonical(new URL(`${t}?dwvar_TTT001-AAA002-WAB_color=NAA`))).toBe(t);
  });
  test('reads the Product nested in the WebPage block', () => {
    const p = parse(page());
    expect(p).toMatchObject({ title: 'TEST COTTON CREW NECK', brand: 'Tom Ford', currency: 'USD', composition: '70% lyocell 30% cotton', reference: 'TTT001-AAA002-WAB', category: 'tshirt' });
    expect(p.images?.length).toBe(2);
  });
  test('files the garment by the shop\'s own breadcrumb when the name does not say', () => {
    const p = parse(page());
    expect(p.category).toBe('tshirt');
    expect(p.notes.join(' ')).not.toMatch(/not clear/);
  });
  test('keeps Italian sizes as written with stock for each', () => {
    const p = parse(page());
    expect(p.variants.map((v) => [v.size, v.availability, v.price, v.colour])).toEqual([
      ['44', 'out_of_stock', 310, 'White'], ['46', 'in_stock', 310, 'White'], ['48', 'in_stock', 310, 'White'], ['50', 'in_stock', 310, 'White'],
    ]);
  });
  test('names no style code and no measurements the page does not give', () => {
    const p = parse(page());
    expect(p.styleCode).toBeUndefined();
    expect(p.measurements).toEqual([]);
    expect(p.bodyRanges).toEqual([]);
  });
  test('a missing price is no price', () => {
    const p = parse(page('"availability":"http://schema.org/InStock"'));
    expect(p.variants.every((v) => v.price === null)).toBe(true);
  });
  const section = (name: string) => `https://www.tomfordfashion.com/en-us/men/ready-to-wear/${name}/?start=0&sz=150`;
  test('one section gives tees to the tee list and polos to the polo list', async () => {
    const net = listNet({ [section('polos-t-shirts')]: polosAndTees });
    expect(await adapter.lists!.read(net, 'tshirt')).toEqual([{
      url: t, title: 'Test Cotton Crew Neck', brand: 'Tom Ford', category: 'tshirt', currency: 'USD', text: 'short sleeve t-shirt', imageUrl: 'https://cdn.media.amplience.net/i/tom_ford/TTT001-AAA002-WAB_APPENDGRID',
      // The list gives color as a code and no sizes, so neither is claimed.
      variants: [{ colour: '', size: '', price: 310, availability: 'unknown' }],
    }]);
    expect(net.calls).toHaveLength(1);
    expect((await adapter.lists!.read(net, 'polo')).map((p) => p.title)).toEqual(['Test Silk Polo']);
  });
  test('jeans go by the word of the shop, with the reduced price and the color that the name begins with', async () => {
    const found = await adapter.lists!.read(listNet({ [section('denim')]: denim }), 'jeans');
    expect(found.map((p) => [p.title, p.variants])).toEqual([['Washed Black Slim Fit Denim', [{ colour: 'Black', size: '', price: 600, availability: 'unknown' }]]]);
  });
  test('an unexpected page lists nothing, and after a refusal nothing more is asked', async () => {
    expect(await adapter.lists!.read(listNet({ [section('shirts')]: '<html><div class="product" data-pid="x">Sorry</div></html>' }), 'shirt')).toEqual([]);
    const refused = listNet({ [section('outerwear')]: new FetchProblem('blocked', 'No') });
    await expect(adapter.lists!.read(refused, 'jacket')).rejects.toThrow('No');
    expect(refused.calls).toHaveLength(1);
  });
});
