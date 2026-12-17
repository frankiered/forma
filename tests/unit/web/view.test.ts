import { describe, expect, it } from 'vitest';
import { flip, has, inAddress, picks, viewIn } from '@/lib/view';
import type { SearchState } from '@/contract/v1';

const facets: SearchState['facets'] = {
  stores: [{ value: 'zara', label: 'Zara', count: 3 }, { value: 'vince', label: 'Vince', count: 2 }], brands: [{ value: 'vince', label: 'Vince', count: 2 }], colours: [{ value: 'grey', label: 'Gray', count: 1 }],
  sizes: [{ value: 'M', label: 'M', count: 4 }], conditions: [], inStock: 5, mySize: 2, likely: 3, price: { min: 10, max: 90 },
};

describe('order and choices in the address of the page', () => {
  it('hold only what differs from the usual', () => {
    expect(viewIn(new URLSearchParams('sort=best&condition=any&limit=60'))).toEqual({});
    expect(viewIn(new URLSearchParams('sort=price_up&stores=zara%7Cvince&inStock=true'))).toEqual({ sort: 'price_up', stores: 'zara|vince', inStock: 'true' });
    expect(inAddress({ sort: 'price_up', stores: 'zara|vince', max: '' })).toBe('?sort=price_up&stores=zara%7Cvince');
    expect(inAddress({})).toBe('');
  });
  it('that make no sense are passed over, each by itself', () => {
    expect(viewIn(new URLSearchParams('sort=cheap&max=ten&min=20&color=red'))).toEqual({ min: '20' });
  });
  it('come back the same', () => {
    const view = { sort: 'brand', colours: 'navy|grey', max: '120', limit: '120' } as const;
    expect(viewIn(new URLSearchParams(inAddress(view)))).toEqual(view);
  });
});

describe('choosing', () => {
  it('adds and takes away one choice', () => {
    expect(flip('', 'zara')).toBe('zara');
    expect(flip('zara', 'vince')).toBe('zara|vince');
    expect(flip('zara|vince', 'ZARA')).toBe('vince');
    expect([has('zara|vince', 'Vince'), has('zara', 'zar')]).toEqual([true, false]);
  });
  it('names every choice that is on, and how to take it away', () => {
    const view = { sort: 'price_up', condition: 'used', stores: 'zara|vince', colours: 'grey', sizes: 'M', min: '20', max: '80', inStock: 'true', mySize: 'true', limit: '120' } as const;
    const on = picks(view, facets, 'USD');
    expect(on.map((p) => p.label)).toEqual(['Used', 'In stock in my size', 'In stock', 'From $20', 'Up to $80', 'Size M', 'Gray', 'Zara', 'Vince']);
    expect(on.find((p) => p.label === 'Zara')!.without).toEqual({ ...view, stores: 'vince', limit: undefined });
    expect(on.find((p) => p.label === 'Used')!.without.condition).toBeUndefined();
    expect(picks({ sort: 'brand', limit: '180' }, facets, 'USD')).toEqual([]);
  });
  it('a choice that nothing has any more is still named', () => expect(picks({ stores: 'gone-store' }, facets, 'USD').map((p) => p.label)).toEqual(['gone-store']));
});
