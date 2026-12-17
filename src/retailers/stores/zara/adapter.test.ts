import { describe, expect, test } from 'vitest';
import { adapterFor } from '@/retailers';
import { storeById } from '@/retailers';
import { zaraFixture, zaraGuide, zaraSection, zaraTile } from './fixture';

const url = 'https://www.zara.com/us/en/demo-knit-tee-p99.html?v1=3';
const adapter = adapterFor(new URL(url));
const parse = (html: string) => adapter.parse([{ url, text: html, kind: 'page' }], adapter.canonical(new URL(url)), '2026-01-02T00:00:00.000Z');
const chest = (p: ReturnType<typeof parse>, size: string) => p.measurements.find((m) => m.size === size && m.field === 'chest');

describe('zara', () => {
  test('is matched by host only and reads the open page, never a request', () => {
    expect(adapter.id).toBe('zara');
    expect(adapterFor(new URL('https://www.zara.com.evil.example/us/en/a-p1.html')).id).toBe('generic');
    expect(adapter.read).toBeUndefined();
    expect(storeById('zara')!.retrieval).toEqual(['browser', 'page']);
  });
  test('reads title, price, per-size stock without a guide, and says the guide was not open', () => {
    const p = parse(zaraFixture());
    expect(p).toMatchObject({ title: 'DEMO KNIT TEE', currency: 'USD', url: 'https://www.zara.com/us/en/demo-knit-tee-p99.html' });
    expect(p.variants.find((v) => v.colour === 'Ecru' && v.size === 'M')).toMatchObject({ availability: 'out_of_stock', price: 29.9 });
    expect(p.variants.find((v) => v.colour === 'Black' && v.size === 'M')!.availability).toBe('in_stock');
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/size guide was not open/i);
  });
  test('reads the guide opened inside the same page, in the chosen unit', () => {
    const p = parse(zaraFixture(zaraGuide('cm')));
    expect(chest(p, 'M')).toMatchObject({ cm: 49, method: 'flat_retailer' });
    expect(p.notes.join(' ')).not.toMatch(/not open/i);
    expect(chest(parse(zaraFixture(zaraGuide('in'))), 'M')).toMatchObject({ originalUnit: 'in', originalValue: 19.3 });
  });
  test('a page with no product data gives no invented fields', () => {
    const p = parse('<html><body><h1>Oops</h1></body></html>');
    expect(p.variants).toEqual([]);
    expect(p.measurements).toEqual([]);
  });
});

describe('the sections, as the window saw them', () => {
  const lists = adapter.windowLists!;
  test('are the US pages for men, and only the page\'s own list counts', () => {
    expect(Object.keys(lists.sections).sort()).toEqual(['jacket', 'jeans', 'knitwear', 'polo', 'shirt', 'shorts', 'trousers', 'tshirt']);
    for (const s of Object.values(lists.sections).flat()) expect(s).toMatch(/^https:\/\/www\.zara\.com\/us\/en\/man-[a-z-]+-l\d+\.html$/);
    expect(lists.holds(new URL('https://www.zara.com/us/en/category/2471837/products?ajax=true'))).toBe(true);
    expect(lists.holds(new URL('https://www.zara.com/us/en/category/2471837/filters?ajax=true'))).toBe(false);
    expect(lists.holds(new URL('https://www.zara.com.evil.example/us/en/category/1/products'))).toBe(false);
  });
  test('some sections carry their list inside the page and never load it', () => {
    const tiles = [zaraTile('REGULAR FIT SHIRT', 'White', { id: '07545200' })];
    const list = JSON.stringify({ category: { id: 2431997 }, productGroups: [{ type: 'main', elements: [{ id: 'a', commercialComponents: tiles }] }] });
    const url = 'https://www.zara.com/us/en/man-shirts-formal-l751.html';
    const html = `<script>window.zara.appConfig = {"a":{}};window.zara.store = {"currencyCode":"USD"};window.zara.viewPayload = ${list};</script><p>{"productGroups":1}</p>`;
    const lists = adapter.windowLists!;
    expect(lists.read({ url, html, answers: [] }, 'shirt').map((p) => p.title)).toEqual(['Regular Fit Shirt']);
    expect(lists.inPage!(html)).not.toBeNull();
    // This one loads its list afterwards, so it is worth waiting for.
    expect(lists.inPage!(html.replace('"productGroups":[', '"other":['))).toBeNull();
    expect(lists.inPage!('<p>Nothing</p>')).toBeNull();
    expect(lists.inPage!('<script>window.zara.viewPayload = {"productGroups":[;</script>')).toBeNull();
  });
  test('give one piece with all its colors, in dollars, with the picture of each', () => {
    const [p, ...rest] = lists.read(zaraSection([zaraTile('BASIC RIBBED TEE', 'White', { others: ['Black', 'Navy'] }), zaraTile('BASIC RIBBED TEE', 'Black', { others: ['White', 'Navy'], availability: 'out_of_stock' })]), 'tshirt');
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ url: 'https://www.zara.com/us/en/basic-ribbed-tee-p01234567.html', title: 'Basic Ribbed Tee', brand: 'Zara', category: 'tshirt', currency: 'USD', condition: 'new', imageUrl: 'https://static.zara.net/assets/01234567-white/e1.jpg?ts=1&w=750' });
    expect(p!.variants).toEqual([
      { colour: 'White', size: '', price: 29.9, availability: 'in_stock' }, { colour: 'Black', size: '', price: 29.9, availability: 'out_of_stock' },
      // The section names this color and says nothing else about it.
      { colour: 'Navy', size: '', price: null, availability: 'unknown' },
    ]);
    expect(p!.pictures!.map((x) => x.colour)).toEqual(['White', 'Black']);
    expect(adapter.canonical(new URL(`${p!.url}?v1=3`))).toBe(p!.url);
  });
  test('leave out what is not clothing, not for men, or belongs to another garment', () => {
    const tiles = [zaraTile('STRIPED POLO SHIRT', 'Navy', { id: '1' }), zaraTile('LEATHER BELT', 'Black', { id: '2' }), zaraTile('SOFT TEE', 'Navy', { id: '3', section: 'WOMAN' }), zaraTile('A LOOK', 'Navy', { id: '4', kind: 'Marketing' }), zaraTile('SOFT TEE', 'Navy', { id: '5' })];
    expect(lists.read(zaraSection(tiles), 'tshirt').map((p) => p.url)).toEqual(['https://www.zara.com/us/en/soft-tee-p5.html']);
    expect(lists.read(zaraSection(tiles), 'polo').map((p) => p.title)).toEqual(['Striped Polo Shirt']);
  });
  test('a section in other money, or without a list, is an error and never a guess', () => {
    expect(() => lists.read(zaraSection([zaraTile('SOFT TEE', 'Navy')], { currency: 'EUR' }), 'tshirt')).toThrow(/dollars/);
    expect(() => lists.read({ ...zaraSection([]), answers: [] }, 'tshirt')).toThrow(/list/);
    expect(() => lists.read({ ...zaraSection([]), answers: [{ url: 'https://www.zara.com/us/en/category/1/products', text: '<html>' }] }, 'tshirt')).toThrow(/list/);
  });
});
