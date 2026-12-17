import { describe, expect, test } from 'vitest';
import { searchView, type SearchHit } from '@/contract/v1';
import { narrow, type Rated } from '@/server/search/narrow';

let n = 0;
const rated = (over: Partial<SearchHit> = {}, more: Partial<Omit<Rated, 'hit'>> = {}): Rated => ({
  hit: {
    productId: null, url: `https://shop.example/${++n}`, title: `Piece ${n}`, brand: 'Vince', store: { id: 'vince', name: 'Vince' }, imageUrl: null, composition: '', hemType: 'unknown', condition: 'new', priceFrom: 100, currency: 'USD',
    colours: ['Navy'], sizesInStock: ['M'], availability: 'in_stock', checkedAt: '2026-01-01T00:00:00Z', match: 'confirmed', notConfirmed: [], verdict: null, closestSize: null, fit: null, ...over,
  },
  sizes: ['M'], mine: false, behind: 0, ...more,
});
const view = (over = {}) => searchView.parse(over);
const shown = (r: ReturnType<typeof narrow>) => r.hits.map((h) => h.title);
const named = (title: string, over: Partial<SearchHit> = {}, more: Partial<Omit<Rated, 'hit'>> = {}) => rated({ title, ...over }, more);

describe('by fit', () => {
  const fit = (likelihood: number, verdict: SearchHit['verdict'] = 'try_first'): Partial<SearchHit> => ({ verdict, fit: { size: 'M', likelihood, basis: 'size_chart', text: '', rests: '', why: '', soldOut: false } });
  const all = [named('May', fit(0.5)), named('Unknown'), named('Likely', fit(0.7)), named('Strong', fit(0.8, 'strong')), named('Likelier', fit(0.9)), named('No', fit(0.1, 'skip')), named('Gone', { ...fit(0.95), availability: 'out_of_stock' }), named('Other', fit(0.95), { behind: 20 })];
  test('from the likeliest on, a measured match first and another kind of piece last', () =>
    expect(shown(narrow(all, view({ sort: 'fit' }), 'USD'))).toEqual(['Strong', 'Likelier', 'Likely', 'May', 'No', 'Unknown', 'Gone', 'Other']));
  test('only what likely fits, with its count', () => {
    const r = narrow(all, view({ likely: 'true' }), 'USD');
    expect(shown(r).sort()).toEqual(['Gone', 'Likelier', 'Likely', 'Other', 'Strong']);
    expect(narrow(all, view(), 'USD').facets.likely).toBe(5);
  });
});
describe('sorting', () => {
  const all = [named('B', { priceFrom: 200, brand: 'Zegna' }), named('C', { priceFrom: null, brand: 'alo' }), named('A', { priceFrom: 80, brand: 'Reiss' }), named('E', { priceFrom: 10, currency: 'EUR', brand: 'Boggi' })];
  test('best keeps the order it came in', () => expect(shown(narrow(all, view(), 'USD'))).toEqual(['B', 'C', 'A', 'E']));
  test('by price: what cannot be compared or is not known comes last, both ways', () => {
    expect(shown(narrow(all, view({ sort: 'price_up' }), 'USD'))).toEqual(['A', 'B', 'E', 'C']);
    expect(shown(narrow(all, view({ sort: 'price_down' }), 'USD'))).toEqual(['B', 'A', 'E', 'C']);
  });
  test('by brand, whatever the letters look like', () => expect(shown(narrow(all, view({ sort: 'brand' }), 'USD'))).toEqual(['C', 'E', 'A', 'B']));
  test('a cheap piece that lacks what was asked for, or is sold out, does not jump to the front', () => {
    const r = narrow([named('Right', { priceFrom: 300 }), named('Other kind', { priceFrom: 5 }, { behind: 20 }), named('Gone', { priceFrom: 9, availability: 'out_of_stock' })], view({ sort: 'price_up' }), 'USD');
    expect(shown(r)).toEqual(['Right', 'Gone', 'Other kind']);
  });
});

describe('narrowing', () => {
  const all = [
    named('Navy new', { colours: ['Midnight navy'], brand: 'Reiss', store: { id: 'reiss', name: 'Reiss' } }, { sizes: ['S', 'M'] }),
    named('Black used', { colours: ['Black'], condition: 'used', store: { id: 'poshmark', name: 'Poshmark' }, priceFrom: 40 }, { sizes: ['L'], mine: true }),
    named('Odd color', { colours: ['Petroleum'], priceFrom: 150, availability: 'out_of_stock', sizesInStock: [] }, { sizes: [] }),
  ];
  test.each([
    [{ condition: 'used' }, ['Black used']], [{ condition: 'new' }, ['Navy new', 'Odd color']], [{ stores: 'poshmark|reiss' }, ['Navy new', 'Black used']], [{ brands: 'reiss' }, ['Navy new']],
    [{ colours: 'navy' }, ['Navy new']], [{ colours: 'other' }, ['Odd color']], [{ sizes: 'L' }, ['Black used']], [{ min: '50', max: '120' }, ['Navy new']], [{ inStock: 'true' }, ['Navy new', 'Black used']], [{ mySize: 'true' }, ['Black used']],
  ])('%o', (over, expected) => expect(shown(narrow(all, view(over), 'USD'))).toEqual(expected));
  test('a price limit leaves out what has no price in that money', () => {
    expect(shown(narrow([named('Euro', { currency: 'EUR', priceFrom: 20 }), named('None', { priceFrom: null }), named('Dollar', { priceFrom: 20 })], view({ max: '50' }), 'USD'))).toEqual(['Dollar']);
  });
  test('says how many there are in all, and gives as many as were asked for', () => {
    const many = Array.from({ length: 70 }, () => rated());
    expect(narrow(many, view(), 'USD')).toMatchObject({ total: 70, found: 70 });
    expect(narrow(many, view(), 'USD').hits).toHaveLength(60);
    expect(narrow(many, view({ limit: '120' }), 'USD').hits).toHaveLength(70);
    expect(narrow([...many, rated({ condition: 'used' })], view({ condition: 'used' }), 'USD')).toMatchObject({ total: 1, found: 71 });
  });
  test('a piece that a store lists once for each color is one piece, and a color finds the right one', () => {
    const two = [named('Linen Pant', { colours: ['Black'], url: 'https://shop.example/black' }), named('Linen Pant', { colours: ['Navy'], url: 'https://shop.example/navy' })];
    expect(narrow(two, view(), 'USD')).toMatchObject({ total: 1, hits: [{ colours: ['Black', 'Navy'] }] });
    expect(narrow(two, view({ colours: 'navy' }), 'USD').hits[0]!.url).toBe('https://shop.example/navy');
  });
});

describe('the choices that are offered', () => {
  const all = [
    rated({ colours: ['Navy', 'Petroleum'], priceFrom: 40 }, { sizes: ['M', 'L'], mine: true }), rated({ colours: ['Navy'], priceFrom: 90 }, { sizes: ['S'] }),
    rated({ colours: ['White'], condition: 'used', store: { id: 'poshmark', name: 'Poshmark' }, brand: 'Reiss', priceFrom: 300 }, { sizes: ['XL'] }),
  ];
  test('come with how many pieces each would show', () => {
    const { facets } = narrow(all, view(), 'USD');
    expect(facets.stores).toEqual([{ value: 'vince', label: 'Vince', count: 2 }, { value: 'poshmark', label: 'Poshmark', count: 1 }]);
    expect(facets.colours).toEqual([{ value: 'navy', label: 'Navy', count: 2 }, { value: 'white', label: 'White', count: 1 }, { value: 'other', label: 'Other colors', count: 1 }]);
    expect(facets.sizes.map((s) => s.value)).toEqual(['S', 'M', 'L', 'XL']);
    expect(facets.conditions).toEqual([{ value: 'new', label: 'New', count: 2 }, { value: 'used', label: 'Used', count: 1 }]);
    expect(facets).toMatchObject({ inStock: 3, mySize: 1, price: { min: 40, max: 300 } });
  });
  test('count with the other filters on and without their own, so that a second store can be added', () => {
    const { facets } = narrow(all, view({ stores: 'vince', colours: 'navy' }), 'USD');
    expect(facets.stores).toEqual([{ value: 'vince', label: 'Vince', count: 2 }]);
    expect(facets.colours.map((c) => [c.value, c.count])).toEqual([['navy', 2], ['other', 1]]);
    expect(facets.price).toEqual({ min: 40, max: 90 });
  });
  test('a choice that is on stays in the list when nothing is left of it', () => {
    const { facets, total } = narrow(all, view({ stores: 'poshmark', colours: 'navy' }), 'USD');
    expect(total).toBe(0);
    expect(facets.colours).toContainEqual({ value: 'navy', label: 'Navy', count: 0 });
    expect(facets.stores).toContainEqual({ value: 'poshmark', label: 'Poshmark', count: 0 });
  });
});
