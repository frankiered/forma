import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { entry, list, page } from './fixture';

const z = 'https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.sand-test-cotton-t-shirt.11112222/';
const at = '2026-01-02T00:00:00.000Z';
const parse = (html: string) => adapter.parse([{ url: z, text: html, kind: 'page' }], z, at);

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

describe('Zegna', () => {
  test('matches its own hosts and keeps the product path only', () => {
    expect(adapter.matches(new URL(z))).toBe(true);
    expect(adapter.matches(new URL('https://zegna.com.example.test/x'))).toBe(false);
    expect(adapter.canonical(new URL(`${z}?utm_source=x#top`))).toBe(z);
  });
  test('reads title, brand, price and image from schema.org data', () => {
    const p = parse(page());
    expect(p).toMatchObject({ title: 'Sand Test Cotton T-shirt', brand: 'Zegna', currency: 'USD', reference: '11112222', composition: '100% cotton', category: 'tshirt' });
    expect(p.variants[0]).toMatchObject({ price: 210, currency: 'USD' });
    expect(p.imageUrl).toBe('https://img.example.test/sand-tee?wid=2250');
  });
  test('does not invent sizes, stock, style codes or garment measurements', () => {
    const p = parse(page());
    expect(p.variants.every((v) => v.size === '' && v.availability === 'unknown')).toBe(true);
    expect(p.styleCode).toBeUndefined();
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/sizes/i);
  });
  test('keeps Italian sizes as written and reads the centimeter body chart as a general chart', () => {
    const p = parse(page());
    const chest = p.bodyRanges.filter((b) => b.measure === 'chest');
    expect(chest).toEqual([expect.objectContaining({ size: '44', minCm: 84, maxCm: 89 }), expect.objectContaining({ size: '50', minCm: 97, maxCm: 102 })]);
    expect(p.bodyRanges.some((b) => b.size === 'M' || b.size === 'XS')).toBe(false);
  });
  test('no price means no price, not zero', () => {
    const p = parse(page(null));
    expect(p.variants.every((v) => v.price === null)).toBe(true);
  });
  const listAt = (section: string, number = 0) => `https://www.zegna.com/content/zegna-commerce/zegna-countries/zegna-us/en/ready-to-wear/${section}/jcr:content/listing-grid.elementList.json?sort=featured&pageNumber=${number}`;
  test('the sweater list gives color, price, sizes and stock, and leaves a jacket and a picture tile out', async () => {
    const net = listNet({ [listAt('sweaters')]: list([entry('1', 'Dark Olive Green and Brown Cashmere Cardigan'), entry('2', 'Navy Blue Wool Jacket'), { title: 'A story' }, entry('3', 'Cotton Turtleneck', { discountPrice: '$1,250.00', outOfStock: true, productSkus: [] })]) });
    expect(await adapter.lists!.read(net, 'knitwear')).toEqual([
      {
        url: 'https://www.zegna.com/us-en/ready-to-wear/sweaters/product.dark-olive-green-and-brown-cashmere-cardigan.1/', title: 'Dark Olive Green and Brown Cashmere Cardigan', brand: 'Zegna', category: 'knitwear', currency: 'USD', imageUrl: 'https://img.example.test/1?wid=2250',
        variants: [['48', 'in_stock'], ['50', 'out_of_stock'], ['52', 'unknown']].map(([size, availability]) => ({ colour: 'Dark Olive Green and Brown', price: 1950, size, availability })),
      },
      expect.objectContaining({ title: 'Cotton Turtleneck', variants: [{ colour: '', price: 1250, size: '', availability: 'out_of_stock' }] }),
    ]);
    // One page holds them all, so the next is not asked for.
    expect(net.calls).toEqual([listAt('sweaters')]);
  });
  test('a blouson is a jacket, and one product in two sections is listed once', async () => {
    const coat = entry('7', 'Black Suede Blouson');
    const net = listNet({ [listAt('coats-and-jackets')]: list([coat], 41), [listAt('coats-and-jackets', 1)]: list([], 41), [listAt('blazers')]: list([{ ...coat, pdpUrl: '/us-en/ready-to-wear/blazers/product.black-suede-blouson.7/' }]) });
    expect((await adapter.lists!.read(net, 'jacket')).map((p) => p.url)).toEqual(['https://www.zegna.com/us-en/ready-to-wear/sweaters/product.black-suede-blouson.7/']);
    expect(net.calls).toHaveLength(3);
  });
  test('a price in another currency is no price', async () => {
    const [p] = await adapter.lists!.read(listNet({ [listAt('t-shirts')]: list([entry('9', 'White T-shirt', { purchasePrice: '€450.00' })]) }), 'tshirt');
    expect(p!.variants.every((v) => v.price === null)).toBe(true);
  });
  test('an unexpected page lists nothing, and after a refusal nothing more is asked', async () => {
    for (const text of ['<html>Back soon</html>', 'null', '{"listElements":[null,5]}']) expect(await adapter.lists!.read(listNet({ [listAt('t-shirts')]: text }), 'tshirt')).toEqual([]);
    const refused = listNet({ [listAt('shirts')]: new FetchProblem('blocked', 'No') });
    await expect(adapter.lists!.read(refused, 'shirt')).rejects.toThrow('No');
    expect(refused.calls).toHaveLength(1);
  });
});
