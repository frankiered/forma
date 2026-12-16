import { describe, expect, test } from 'vitest';
import { parseRequest } from '@/server/search/query';
import type { Net } from '@/server/net/problem';
import adapter from './adapter';
import { listing, page } from './fixture';

const t = 'https://www.tomfordfashion.com/en-us/test-cotton-crew-neck/TTT001-AAA002-WAB.html';
const at = '2026-01-02T00:00:00.000Z';
const parse = (html: string) => adapter.parse([{ url: t, text: html, kind: 'page' }], t, at);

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
  test('discover reads the one public listing and returns product links without variation parameters', async () => {
    const calls: string[] = [];
    const net: Net = { get: async (url) => { calls.push(url); return { url, status: 200, contentType: 'text/html', text: listing, bytes: new Uint8Array(), fetchedAt: at }; } };
    const found = await adapter.discover!(net, parseRequest('t-shirt'));
    expect(calls).toEqual(['https://www.tomfordfashion.com/en-us/men/ready-to-wear/polos-t-shirts/']);
    expect(found.map((c) => c.url)).toEqual(['https://www.tomfordfashion.com/en-us/test-cotton-crew-neck/TTT001-AAA002-WAB.html', 'https://www.tomfordfashion.com/en-us/test-silk-polo/TTT003-AAA004-NAA.html']);
  });
});
