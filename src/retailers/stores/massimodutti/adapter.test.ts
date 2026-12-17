import { describe, expect, test } from 'vitest';
import { adapterFor, storeById } from '@/retailers';
import { parseChart } from '@/server/import/chart';
import { massimoFixture, massimoGuide, massimoPiece, massimoSection, massimoWritten } from './fixture';

const url = 'https://www.massimodutti.com/us/demo-polo-l77?colorId=800';
const adapter = adapterFor(new URL(url));
const at = '2026-01-02T00:00:00.000Z';
const parse = (...pages: string[]) => adapter.parse(pages.map((text) => ({ url, text, kind: 'page' as const })), adapter.canonical(new URL(url)), at);
const rows = (chest: string): [string, string][] => [['CHEST/BUST', chest], ['SHOULDER WIDTH', '45'], ['BACK LENGTH', '70']];
const cell = (p: ReturnType<typeof parse>, size: string, field: string) => p.measurements.find((m) => m.size === size && m.field === field);

describe('massimodutti', () => {
  test('is matched by host only and reads the open page, never a request', () => {
    expect(adapter.id).toBe('massimodutti');
    expect(adapterFor(new URL('https://massimodutti.com.evil.example/us/a-l1')).id).toBe('generic');
    expect(adapter.read).toBeUndefined();
    expect(storeById('massimodutti')!.retrieval).toEqual(['browser', 'page']);
  });
  test('without the guide: colour stock stays unknown per size, price kept, and it says the guide was not open', () => {
    const p = parse(massimoFixture());
    expect(p).toMatchObject({ title: 'Demo pique polo shirt', reference: '0123/456', url: 'https://www.massimodutti.com/us/demo-polo-l77' });
    expect(p.variants.find((v) => v.colour === 'Ecru' && v.size === 'M')).toMatchObject({ availability: 'unknown', price: 69.9 });
    expect(p.variants.find((v) => v.colour === 'Black')!.availability).toBe('out_of_stock');
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/size guide was not open/i);
  });
  test('one page with the guide open gives the chosen size, chest halved once', () => {
    const p = parse(massimoFixture(massimoGuide('M', rows('104'))));
    expect(cell(p, 'M', 'chest')).toMatchObject({ cm: 52, originalValue: 104, method: 'circumference_halved' });
    expect(cell(p, 'M', 'shoulder')!.cm).toBe(45);
    expect(cell(p, 'S', 'chest')).toBeUndefined();
    expect(p.notes.join(' ')).not.toMatch(/not open/i);
  });
  test('several sizes read from several opened pages', () => {
    const p = parse(massimoFixture(massimoGuide('S', rows('98'))), massimoFixture(massimoGuide('M', rows('104'))));
    expect(cell(p, 'S', 'chest')!.cm).toBe(49);
    expect(cell(p, 'M', 'chest')!.cm).toBe(52);
  });
  test('a sold-out banner against in-stock data is a conflict, not stock', () => {
    const p = parse(massimoFixture('', 'OUT OF STOCK - SEE SIMILAR'));
    expect(p.variants.filter((v) => v.colour === 'Ecru').every((v) => v.availability === 'unknown')).toBe(true);
    expect(p.notes.join(' ')).toMatch(/disagree/i);
  });
});

describe('the sections, as the window saw them', () => {
  const lists = adapter.windowLists!;
  const M = { 'CHEST/BUST ': 104, 'BACK LENGTH ': 68, 'SHOULDER WIDTH': 48 };
  test('are the US pages for men', () => {
    expect(Object.keys(lists.sections).sort()).toEqual(['jacket', 'jeans', 'knitwear', 'polo', 'shirt', 'shorts', 'trousers', 'tshirt']);
    for (const s of Object.values(lists.sections).flat()) expect(s).toMatch(/^https:\/\/www\.massimodutti\.com\/us\/men\/[a-z/-]+-n\d+$/);
    expect(lists.holds(new URL('https://www.massimodutti.com/itxrest/3/catalog/store/1/2/productsArray?productIds=1'))).toBe(true);
    expect(lists.holds(new URL('https://www.massimodutti.com/itxrest/2/catalog/store/1/2/category/3'))).toBe(false);
  });
  test('give price, fabric, and stock for every color and size', () => {
    const [p, ...rest] = lists.read(massimoSection([massimoPiece('100% COTTON T-SHIRT', [['WHITE', [['M', 'SHOW'], ['L', 'SOLD_OUT'], ['XL', 'COMING_SOON']]], ['NAVY BLUE', [['M', 'SOLD_OUT']]]])]), 'tshirt');
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ url: 'https://www.massimodutti.com/us/100-cotton-t-shirt-l00123456', title: '100% COTTON T-SHIRT', brand: 'Massimo Dutti', currency: 'USD', composition: '95% cotton, 5% elastane', imageUrl: 'https://static.massimodutti.net/assets/00123456-0-o1.jpg?ts=1&w=800&f=auto' });
    expect(p!.variants).toEqual([
      { colour: 'White', size: 'M', price: 69.9, availability: 'in_stock' }, { colour: 'White', size: 'L', price: 69.9, availability: 'out_of_stock' }, { colour: 'White', size: 'XL', price: 69.9, availability: 'out_of_stock' },
      { colour: 'Navy Blue', size: 'M', price: 69.9, availability: 'out_of_stock' },
    ]);
    expect(p!.pictures!.map((x) => x.colour)).toEqual(['White', 'Navy Blue']);
  });
  test('keep the numbers of the size guide, and what the store says about them', () => {
    const [p] = lists.read(massimoSection([massimoPiece('Cotton T-shirt', [['WHITE', [['S', 'SHOW'], ['M', 'SHOW', M]]], ['BLACK', [['S', 'SHOW', { ...M, 'CHEST/BUST ': 98 }], ['M', 'SHOW', M]]]])]), 'tshirt');
    expect(p!.chart!.rows).toEqual([['Size', 'Chest/bust', 'Back length', 'Shoulder width'], ['S', '98 cm', '68 cm', '48 cm'], ['M', '104 cm', '68 cm', '48 cm']]);
    const read = parseChart(p!.chart!.rows, { context: p!.chart!.about, knownSizes: ['S', 'M'], reliability: 'retailer_product' });
    expect(read.measurements.find((m) => m.size === 'M' && m.field === 'chest')).toMatchObject({ cm: 52, originalValue: 104, method: 'circumference_halved' });
    expect(read.questions).toEqual([]);
  });
  test('a number that two colors of one size do not share is left out, and the others stay', () => {
    const [p] = lists.read(massimoSection([massimoPiece('Cotton T-shirt', [['WHITE', [['M', 'SHOW', M], ['L', 'SHOW', M]]], ['BLACK', [['M', 'SHOW', { ...M, 'CHEST/BUST ': 110 }]]], ['RED', [['M', 'SHOW', M]]]])]), 'tshirt');
    expect(p!.chart!.rows).toEqual([['Size', 'Chest/bust', 'Back length', 'Shoulder width'], ['M', '', '68 cm', '48 cm'], ['L', '104 cm', '68 cm', '48 cm']]);
    const [q] = lists.read(massimoSection([massimoPiece('Cotton T-shirt', [['WHITE', [['M', 'SHOW', { 'CHEST/BUST ': 104 }]]], ['BLACK', [['M', 'SHOW', { 'CHEST/BUST ': 110 }]]]])]), 'tshirt');
    expect(q!.chart).toBeUndefined();
  });
  test('trousers have their waist and hip doubled, and their legs as they lie', () => {
    const numbers = { LENGTH: 108, WAIST: 88, HIP: 110, 'HEM WIDTH': 21, 'FRONT SHOT': 29, 'REAR SHOT': 40, 'INNER THIGH LENGTH': 80, 'THIGH WIDE': 29 };
    const [p] = lists.read(massimoSection([massimoPiece('Straight fit jeans', [['BLUE', [['32', 'SHOW', numbers]]]])]), 'jeans');
    const read = parseChart(p!.chart!.rows, { category: 'jeans', context: p!.chart!.about, knownSizes: ['32'] });
    expect(Object.fromEntries(read.measurements.map((m) => [m.field, m.cm]))).toEqual({ trouserWaistband: 44, hip: 55, legOpening: 21, frontRise: 29, inseam: 80, thigh: 29, outseam: 108 });
  });
  test('one address is one piece, and what is not for men or not clothing stays out', () => {
    const one = massimoPiece('Cotton T-shirt', [['WHITE', [['M', 'SHOW']]]]);
    const all = [one, one, massimoPiece('Silk T-shirt', [['WHITE', [['M', 'SHOW']]]], { id: '2', section: 'WOMEN' }), massimoPiece('Boots', [['BLACK', [['42', 'SHOW']]]], { id: '3', type: 'Footwear' }), massimoPiece('Linen polo shirt', [['WHITE', [['M', 'SHOW']]]], { id: '4' })];
    expect(lists.read(massimoSection(all), 'tshirt').map((p) => p.title)).toEqual(['Cotton T-shirt']);
  });
  test('a section that carries its first pieces in the page gives the same as one that loads them', () => {
    const coat = massimoPiece('Wool coat', [['NAVY', [['M', 'SHOW', { 'CHEST/BUST': 120 }], ['L', 'SOLD_OUT', { 'CHEST/BUST': 126 }]]]], { id: '02890363', price: '59000' });
    const inPage = massimoWritten([coat]);
    const loaded = lists.read(massimoSection([coat]), 'jacket');
    expect(loaded).toHaveLength(1);
    expect(lists.read(inPage, 'jacket')).toEqual(loaded);
    expect(lists.inPage!(inPage.html)).not.toBeNull();
    expect(lists.inPage!('<script id="mdfrontw-state" type="application/json">{"FOOTER_STRUCTURE":[]}</script>')).toBeNull();
    expect(lists.inPage!('<script id="mdfrontw-state" type="application/json">{"TRANSFER</script>')).toBeNull();
    expect(lists.inPage!('<p>Nothing</p>')).toBeNull();
    // What was loaded afterwards is added to what the page began with.
    const more = massimoSection([massimoPiece('Long coat', [['GREY', [['M', 'SHOW']]]], { id: '02890364' })]);
    expect(lists.read({ ...inPage, answers: more.answers }, 'jacket').map((x) => x.title).sort()).toEqual(['Long coat', 'Wool coat']);
  });
  test('a section in other money, or without a list, is an error and never a guess', () => {
    expect(() => lists.read(massimoSection([], { currency: 'EUR' }), 'tshirt')).toThrow(/dollars/);
    expect(() => lists.read({ ...massimoSection([]), answers: [] }, 'tshirt')).toThrow(/list/);
  });
});
