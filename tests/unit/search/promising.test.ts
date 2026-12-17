import { describe, expect, test } from 'vitest';
import { promising } from '@/server/search/promising';
import { parseRequest } from '@/server/search/query';

const link = (title: string, slug = title.toLowerCase().replaceAll(' ', '-')) => ({ url: `https://shop.example/products/${slug}`, title });
const order = (request: string, ...titles: string[]) => promising(titles.map((t) => link(t)), parseRequest(request)).map((c) => c.title);

describe('which links are opened first', () => {
  test('the words of the request decide, and equal links keep the order of the shop', () => {
    expect(order('navy linen tee', 'Red Cotton Tee', 'Plain Tee', 'Navy Tee', 'Navy Linen Tee', 'Other Tee')).toEqual(['Navy Linen Tee', 'Navy Tee', 'Plain Tee', 'Other Tee', 'Red Cotton Tee']);
  });
  test('another kind of garment is not opened at all', () => {
    expect(order('white linen shirt', 'Linen Crew T-Shirt', 'Linen Shirt', 'Chino Pants', 'The Weekender')).toEqual(['Linen Shirt', 'The Weekender']);
  });
  test('the address counts when the name says nothing', () => {
    const q = parseRequest('navy tee');
    expect(promising([link('Clive 3323', 'clive-3323-tee-black'), link('Clive 3323', 'clive-3323-tee-navy')], q).map((c) => c.url)).toEqual(['https://shop.example/products/clive-3323-tee-navy', 'https://shop.example/products/clive-3323-tee-black']);
  });
  test('a shop that writes "T Shirt" sells tees too', () => expect(order('navy tee', 'Broken In T Shirt', 'Oxford Shirt')).toEqual(['Broken In T Shirt']));
  test('a broken address does no harm', () => expect(promising([{ url: 'https://shop.example/%E0%A4%A', title: 'Tee' }], parseRequest('navy tee'))).toHaveLength(1));
});
