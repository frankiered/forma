import { describe, expect, test } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import adapter from './adapter';
import { measured, product, section, withoutPayload } from './fixture';

const url = 'https://www.ssense.com/en-us/men/product/testmaker/navy-crewneck-t-shirt/100200300';
const at = '2026-01-02T00:00:00.000Z';
const read = (text: string) => adapter.parse([{ url, text, kind: 'page' }], url, at);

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

describe('SSENSE', () => {
  test('matches its own hosts and keeps the product path only', () => {
    expect(adapter.matches(new URL(url))).toBe(true);
    expect(adapter.matches(new URL('https://ssense.com.evil.example/x'))).toBe(false);
    expect(adapter.canonical(new URL(`${url}?utm_source=a&size=M`))).toBe(url);
  });
  test('keeps the maker, the shop code and the maker colour apart', () => {
    const p = read(product);
    expect(p).toMatchObject({ retailer: 'ssense', title: 'Navy Crewneck T-shirt', brand: 'Testmaker', reference: '999001X00000', composition: '100% cotton', category: 'tshirt' });
    expect(p.styleCode).toBeUndefined();
    expect(p.variants.map((v) => v.colour)).toEqual(['Navy', 'Navy', 'Navy']);
  });
  test('reads stock and price by size, and the barcode only where the page gives one', () => {
    const p = read(product);
    expect(p.variants.map((v) => [v.size, v.availability, v.price])).toEqual([['S', 'in_stock', 120], ['M', 'out_of_stock', 120], ['L', 'in_stock', 120]]);
    expect(p.variants[0]!.gtin).toBe('0000000000017');
    expect(p.variants[1]!.gtin).toBeUndefined();
    expect(p.currency).toBe('USD');
  });
  test('reads garment measurements per size and ignores the model', () => {
    const p = read(product);
    expect(p.measurements.find((m) => m.size === 'M' && m.field === 'chest')).toMatchObject({ cm: 52, method: 'flat_retailer', reliability: 'retailer_product' });
    expect(p.measurements.find((m) => m.size === 'L' && m.field === 'sleeveLength')!.cm).toBe(23);
    expect(p.measurements.some((m) => m.cm === 90 || m.cm === 185)).toBe(false);
    expect(p.bodyRanges).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/model/i);
  });
  test('reads what the shop measured on trousers, and a length of a shirt as the one at the back', () => {
    const cm = (p: ReturnType<typeof read>, size: string) => Object.fromEntries(p.measurements.filter((m) => m.size === size).map((m) => [m.field, m.cm]));
    expect(cm(read(measured('Navy Wide Trousers', { 46: { waist: 41, inseam: 80, front_rise: 30, leg_opening: 24 }, 48: { waist: 43, inseam: 80, front_rise: 31, leg_opening: 25 } })), '48')).toEqual({ trouserWaistband: 43, inseam: 80, frontRise: 31, legOpening: 25 });
    expect(cm(read(measured('Navy Poplin Shirt', { M: { chest: 62, length: 75, shoulder: 50 } })), 'M')).toEqual({ chest: 62, backLength: 75, shoulder: 50 });
  });
  test('without the page payload it still gives title, price and no invented sizes', () => {
    const p = read(withoutPayload);
    expect(p.title).toBe('Navy Crewneck T-shirt');
    expect(p.measurements).toEqual([]);
    expect(p.variants.every((v) => v.size === '')).toBe(true);
  });
  const shop = 'https://www.ssense.com/en-us/men';
  test('the jacket list joins two sections, with the maker on each piece, and leaves suits and jeans out', async () => {
    const net = listNet({
      [`${shop}/jackets-coats`]: section([1, 'Testmaker', 'Black & Off-White Padded Coat', 900], [2, 'Testmaker', 'Blue Straight Jeans', 300], [3, 'Othermaker', 'Stone Work Jacket', 450, 'OutOfStock']),
      [`${shop}/suits-blazers`]: section([1, 'Testmaker', 'Black & Off-White Padded Coat', 900], [4, 'Othermaker', 'Navy Wool Suit', 1500], [5, 'Othermaker', 'SSENSE Exclusive Navy Wool Blazer', 700]),
    });
    const found = await adapter.lists!.read(net, 'jacket');
    expect(found.map((p) => [p.url, p.brand, p.title, p.variants])).toEqual([
      [`${shop}/product/testmaker/piece/1`, 'Testmaker', 'Black & Off-White Padded Coat', [{ colour: 'Black & Off-White', size: '', price: 900, availability: 'unknown' }]],
      [`${shop}/product/othermaker/piece/3`, 'Othermaker', 'Stone Work Jacket', [{ colour: '', size: '', price: 450, availability: 'out_of_stock' }]],
      [`${shop}/product/othermaker/piece/5`, 'Othermaker', 'SSENSE Exclusive Navy Wool Blazer', [{ colour: 'Navy', size: '', price: 700, availability: 'unknown' }]],
    ]);
    expect(found[0]).toMatchObject({ category: 'jacket', currency: 'USD', imageUrl: 'https://img.example.net/1.jpg' });
    expect(net.calls).toHaveLength(2);
  });
  test('the second section keeps its room when the first is full', async () => {
    const many = (from: number, name: string) => section(...Array.from({ length: 120 }, (_, i): [number, string, string, number] => [from + i, 'Testmaker', name, 100]));
    const found = await adapter.lists!.read(listNet({ [`${shop}/jackets-coats`]: many(1000, 'Black Coat'), [`${shop}/suits-blazers`]: many(2000, 'Navy Blazer') }), 'jacket');
    expect(found).toHaveLength(150);
    expect(found.filter((p) => p.title === 'Navy Blazer')).toHaveLength(75);
  });
  test('an unexpected page lists nothing, and after a refusal nothing more is asked', async () => {
    expect(await adapter.lists!.read(listNet({ [`${shop}/jeans`]: '<html><script type="application/ld+json">{"@type":"Product", oops}</script></html>' }), 'jeans')).toEqual([]);
    const refused = listNet({ [`${shop}/jackets-coats`]: new FetchProblem('rate_limited', 'Too many') });
    await expect(adapter.lists!.read(refused, 'jacket')).rejects.toThrow('Too many');
    expect(refused.calls).toHaveLength(1);
  });
});
