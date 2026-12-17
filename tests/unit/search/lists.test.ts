import { describe, expect, test } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { shopifyStore } from '@/retailers/shopify';
import { categoryFrom } from '@/server/import/facts';
import { FetchProblem, type Net } from '@/server/net/problem';
import { parseRequest } from '@/server/search/query';

describe('the words people use', () => {
  const kinds: [CategoryId, string[]][] = [
    ['trousers', ['pants', 'black pants', 'navy trousers', 'chinos', 'cargo pants', 'joggers', 'sweatpants', 'linen slacks', 'pleated trouser']],
    ['jacket', ['jacket', 'jackets', 'leather jackets', 'coats', 'wool overcoat', 'blazers', 'navy blazer', 'parka', 'puffer', 'bombers', 'field jacket', 'peacoat', 'trench coat', 'sport coat', 'gilet', 'black suede jacket']],
    ['knitwear', ['sweaters', 'cardigans', 'jumpers', 'hoodies', 'grey hoodie', 'sweatshirt', 'cashmere pullover', 'knitwear', 'turtleneck sweater', 'crewneck sweatshirt']],
    ['jeans', ['jeans', 'black denim jeans', 'slim jeans']], ['shorts', ['shorts', 'swim shorts', 'linen short']],
    ['polo', ['polos', 'knit polo', 'polo shirt']], ['shirt', ['linen shirt', 'oxford shirts', 'button down shirt', 'flannel', 'overshirt', 'denim shirt']],
    ['tshirt', ['tee', 't shirts', 'tees', 'short sleeve t-shirt', 'knit t-shirt', 'pocket tee']],
  ];
  test.each(kinds)('%s', (kind, words) => {
    for (const w of words) expect([w, parseRequest(w).category, parseRequest(w).clear]).toEqual([w, kind, true]);
  });
  test('a garment is named by what it is, not by what it goes with', () => {
    for (const [title, kind] of [['Denim Jacket', 'jacket'], ['Sweater Polo', 'polo'], ['Cotton Crew Socks', null], ['Leather Belt', null], ['Coated Jeans', 'jeans'], ['Shirt Jacket', 'jacket'], ['Boxer Briefs', null], ['Sport Coat in Wool', 'jacket'], ['Sweat Short', 'shorts'], ['T-Shirt Dress', 'tshirt'], ['Panama Hat', null], ['Ribbed Knit Beanie', null], ['Wool Trucker Hat', null], ['Knit Tie', null], ['Tie-Dye T-Shirt', 'tshirt'], ['Boot Cut Jeans', 'jeans'], ['The Jean, Boot Cut', 'jeans'], ['Black Watch Flannel Shirt', 'shirt'], ['Wool Coat with Belt', 'jacket'], ['Ring-Spun Tee', 'tshirt']] as const) expect([title, categoryFrom(title)]).toEqual([title, kind]);
  });
});

describe('what a Shopify shop sells', () => {
  const shop = shopifyStore({ id: 'invented', label: 'Invented', host: 'shop.example', brand: 'Invented', lists: { at: 'www.shop.example', currency: 'USD', collections: { trousers: ['mens-pants', 'mens-chinos'] } } });
  const variant = (id: number, colour: string, size: string, over = {}) => ({ id, option1: colour, option2: size, price: '98.00', available: true, ...over });
  const product = (handle: string, over = {}) => ({ title: 'Field Pant', handle, vendor: 'x', product_type: 'Pants', body_html: '<p>98% cotton, 2% elastane. Slim fit.</p>', images: [{ src: '//cdn.shop.example/a.jpg' }], options: [{ name: 'Color' }, { name: 'Size' }], variants: [variant(1, 'NAVY', '32'), variant(2, 'NAVY', '34', { available: false }), variant(3, 'Olive', '32', { price: '78.50' })], ...over });
  const asked: string[] = [];
  const net = (files: Record<string, unknown>): Net => ({
    get: async (url) => {
      asked.push(url);
      const key = Object.keys(files).find((k) => url.includes(`/collections/${k}/`));
      if (!key) throw new FetchProblem('not_found', 'none');
      const text = typeof files[key] === 'string' ? files[key] : JSON.stringify({ products: files[key] });
      return { url, status: 200, contentType: 'application/json', text, bytes: new TextEncoder().encode(text), fetchedAt: '2026-12-16T00:00:00.000Z' };
    },
  });

  test('comes with price, color, sizes and stock from one request for each collection', async () => {
    const pieces = await shop.lists!.read(net({ 'mens-pants': [product('field-pant')], 'mens-chinos': [product('chino')] }), 'trousers');
    expect(asked).toEqual(['https://www.shop.example/collections/mens-pants/products.json?limit=150', 'https://www.shop.example/collections/mens-chinos/products.json?limit=150']);
    expect(pieces.map((p) => p.url)).toEqual(['https://www.shop.example/products/field-pant', 'https://www.shop.example/products/chino']);
    expect(pieces[0]).toEqual({
      url: 'https://www.shop.example/products/field-pant', title: 'Field Pant', brand: 'Invented', category: 'trousers', imageUrl: 'https://cdn.shop.example/a.jpg', currency: 'USD', composition: '98% cotton, 2% elastane', text: 'Pants. 98% cotton, 2% elastane. Slim fit.',
      variants: [{ colour: 'Navy', size: '32', price: 98, availability: 'in_stock' }, { colour: 'Navy', size: '34', price: 98, availability: 'out_of_stock' }, { colour: 'Olive', size: '32', price: 78.5, availability: 'in_stock' }],
    });
  });
  test('the same product in two collections is one piece, and another garment is left out', async () => {
    const pieces = await shop.lists!.read(net({ 'mens-pants': [product('a'), product('belt', { title: 'Leather Belt', product_type: 'Accessories' }), product('jacket', { title: 'Field Jacket', product_type: 'Outerwear' })], 'mens-chinos': [product('a')] }), 'trousers');
    expect(pieces.map((p) => p.url.split('/').at(-1))).toEqual(['a']);
  });
  test('one collection that is gone does not lose the other, and when all fail it says so', async () => {
    expect(await shop.lists!.read(net({ 'mens-chinos': [product('a')] }), 'trousers')).toHaveLength(1);
    await expect(shop.lists!.read(net({}), 'trousers')).rejects.toMatchObject({ code: 'not_found' });
    await expect(shop.lists!.read(net({ 'mens-pants': '<html>', 'mens-chinos': '<html>' }), 'trousers')).rejects.toThrow(/could not be understood/);
  });
  test('a collection that cannot be understood is said aloud, beside what the others gave', async () => {
    const missed: string[] = [];
    expect(await shop.lists!.read(net({ 'mens-pants': '<html>', 'mens-chinos': [product('a')] }), 'trousers', (why) => missed.push(why))).toHaveLength(1);
    expect(missed).toEqual(['A part of the list could not be understood.']);
  });
  test('in a collection for several garments only a piece whose kind is known is taken', async () => {
    const tops = shopifyStore({ id: 'invented', label: 'Invented', host: 'shop.example', brand: 'Invented', lists: { at: 'www.shop.example', currency: 'USD', collections: { shirt: ['tops'], jacket: ['tops', 'coats'] } } });
    const files = net({ tops: [product('x', { title: 'The Robin', product_type: 'Tops' }), product('y', { title: 'Field Jacket', product_type: '' })], coats: [product('z', { title: 'The Wren', product_type: 'Outer' })] });
    expect((await tops.lists!.read(files, 'shirt')).map((p) => p.title)).toEqual([]);
    expect((await tops.lists!.read(files, 'jacket')).map((p) => p.title)).toEqual(['Field Jacket', 'The Wren']);
  });
  test('it names the garments it can list, and offers nothing for others', async () => {
    expect(shop.lists!.categories).toEqual(['trousers']);
    expect(await shop.lists!.read(net({}), 'jacket')).toEqual([]);
  });
  test('the shop’s own type wins where the words of a name mislead', async () => {
    const typed = shopifyStore({ id: 'invented', label: 'Invented', host: 'shop.example', lists: { at: 'www.shop.example', currency: 'USD', collections: { trousers: ['mens-pants'] }, kind: (p) => (p.product_type === 'Bottoms' ? 'trousers' : null) } });
    const pieces = await typed.lists!.read(net({ 'mens-pants': [product('chino', { title: 'The Chino - Trench Coat Khaki', product_type: 'Bottoms' }), product('coat', { title: 'Trench Coat', product_type: 'Outerwear' })] }), 'trousers');
    expect(pieces.map((p) => p.title)).toEqual(['The Chino - Trench Coat Khaki']);
  });
  test('a color that stands only in the tags is found', async () => {
    const tagged = shopifyStore({ id: 'invented', label: 'Invented', host: 'shop.example', colourFrom: (p) => (Array.isArray(p.tags) ? p.tags : []).find((t) => t === 'Navy') ?? '', lists: { at: 'www.shop.example', currency: 'USD', collections: { trousers: ['mens-pants'] } } });
    const [found] = await tagged.lists!.read(net({ 'mens-pants': [product('chino', { title: 'The Chino', product_type: 'Pants', options: [{ name: 'Size' }], variants: [{ option1: '32', price: '98.00', available: true }], tags: ['New', 'Navy'] })] }), 'trousers');
    expect(found!.variants).toMatchObject([{ colour: 'Navy', size: '32', price: 98 }]);
  });
  test('has a picture for each color when there are several', async () => {
    const shown = (colour: string, size: string, src?: string) => ({ option1: colour, option2: size, price: '98.00', available: true, ...(src ? { featured_image: { src } } : {}) });
    const two = product('chino', { options: [{ name: 'Color' }, { name: 'Size' }], variants: [shown('Navy', '30', 'https://cdn.shop.example/navy.jpg'), shown('Navy', '32', 'https://cdn.shop.example/navy.jpg'), shown('Black', '30', '//cdn.shop.example/black.jpg'), shown('Sand', '30', 'javascript:alert(1)')] });
    const one = product('one', { title: 'One Pant', options: [{ name: 'Color' }, { name: 'Size' }], variants: [shown('Navy', '30', 'https://cdn.shop.example/navy.jpg')] });
    const [first, second] = await shop.lists!.read(net({ 'mens-pants': [two, one] }), 'trousers');
    expect(first!.pictures).toEqual([{ colour: 'Navy', imageUrl: 'https://cdn.shop.example/navy.jpg' }, { colour: 'Black', imageUrl: 'https://cdn.shop.example/black.jpg' }]);
    expect(second!.pictures).toBeUndefined();
  });
  test('numbers that stand far down in a description become a chart, and a piece without them has none', async () => {
    const measuring = shopifyStore({ id: 'invented', label: 'Invented', host: 'shop.example', lists: { at: 'www.shop.example', currency: 'USD', collections: { trousers: ['mens-pants'] },
      chart: (p, category) => { const rise = /(\d+)" rise/.exec(p.body_html ?? '')?.[1]; return rise ? { rows: [['Size', 'Rise'], ['32', `${rise} in`]], about: category } : undefined; } } });
    const long = product('long', { body_html: `<p>${'Woven in a small mill. '.repeat(60)}With a 11" rise.</p>` });
    const [first, second] = await measuring.lists!.read(net({ 'mens-pants': [long, product('plain')] }), 'trousers');
    expect(first!.text).not.toContain('rise');
    expect(first!.chart).toEqual({ rows: [['Size', 'Rise'], ['32', '11 in']], about: 'trousers' });
    expect(second).not.toHaveProperty('chart');
  });
  test('a strange handle never becomes an address', async () => {
    expect(await shop.lists!.read(net({ 'mens-pants': [product('../../cart'), product('a?b')], 'mens-chinos': [] }), 'trousers')).toEqual([]);
  });
});
