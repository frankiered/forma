import { describe, expect, it } from 'vitest';
import { FetchProblem, type Net } from '@/server/net/problem';
import nn07 from './adapter';
import { URL_NN, overshirts, page } from './fixture';

const at = '2026-12-16T00:00:00Z';
const parse = (html = page()) => nn07.parse([{ url: URL_NN, text: html, kind: 'page' }], URL_NN, at);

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

describe('nn07', () => {
  it('owns its host and keeps the US storefront path', () => {
    expect(nn07.matches(new URL(URL_NN))).toBe(true);
    expect(nn07.matches(new URL('https://nn07.com.evil.example/en/us/x'))).toBe(false);
    expect(nn07.canonical(new URL(`${URL_NN}?utm_source=x#top`))).toBe(URL_NN);
    expect(nn07.canonical(new URL('https://www.nn07.com/en/eu/test-tee-9999-black'))).toBe(URL_NN);
  });
  it('reads identity, variants, price currency and stock from the schema.org data', () => {
    const p = parse();
    expect(p.brand).toBe('NN.07');
    expect(p.title).toBe('Test Tee 9999');
    expect(p.category).toBe('tshirt');
    expect(p.variants.map((v) => [v.colour, v.size, v.price, v.currency, v.availability])).toEqual([
      ['Black', 'S', 110, 'USD', 'in_stock'], ['Black', 'M', 110, 'USD', 'out_of_stock'], ['Black', 'L', 110, 'USD', 'in_stock'],
    ]);
  });
  it('keeps only the color on this page, each with the address of this page', () => {
    const p = parse();
    expect(p.variants).toHaveLength(3);
    expect(p.variants.every((v) => v.colour === 'Black' && v.url === URL_NN)).toBe(true);
  });
  it('takes composition and the fit name from the product details', () => {
    const p = parse();
    expect(p.composition).toBe('50% Cotton, 50% TENCEL™ Modal');
    expect(p.fitText).toMatch(/^Regular fit/);
  });
  it('reads the garment measurements of this product, taking the centimeter figure and not doubling', () => {
    const p = parse();
    const chest = p.measurements.find((m) => m.size === 'M' && m.field === 'chest');
    expect(chest?.cm).toBe(52);
    expect(chest?.reliability).toBe('retailer_product');
    expect(p.measurements.find((m) => m.size === 'L' && m.field === 'backLength')?.cm).toBe(71);
    expect(p.measurements.some((m) => m.cm < 20)).toBe(false);
  });
  it('ignores a chart that belongs to another product on the page', () => {
    const p = parse(page(true));
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/another product|not belong/i);
  });
  it('gives no measurements when the page state is missing', () => {
    expect(parse('<html></html>').measurements).toEqual([]);
  });
  const shop = 'https://www.nn07.com/en/us';
  it('lists shirts and overshirts with price and color, and leaves a blazer out', async () => {
    const net = listNet({ [`${shop}/overshirts`]: overshirts });
    expect(await nn07.lists!.read(net, 'shirt')).toEqual([
      { url: `${shop}/test-overshirt-1-dark-army`, title: 'Test Boxy wool overshirt', brand: 'NN.07', category: 'shirt', currency: 'USD', imageUrl: `https://images.example.net/test-overshirt-1-dark-army.jpg`, composition: '100% wool', text: 'Overshirt in 100% wool.', variants: [{ colour: 'Dark Army', size: '', price: 350, availability: 'unknown' }] },
      // The badge is not the name, a space stands between the thousands, and the lower price is the one to pay.
      { url: `${shop}/sample-2-black`, title: 'Sample Goat suede overshirt', brand: 'NN.07', category: 'shirt', currency: 'USD', imageUrl: `https://images.example.net/sample-2-black.jpg`, text: 'Heavy suede.', variants: [{ colour: '', size: '', price: 1090, availability: 'unknown' }] },
    ]);
    expect(net.calls).toEqual([`${shop}/shirts`, `${shop}/overshirts`]);
    expect((await nn07.lists!.read(listNet({ [`${shop}/overshirts`]: overshirts }), 'jacket')).map((p) => p.title)).toEqual(['Blaze Double breasted wool blazer']);
  });
  it('lists nothing from an unexpected page and asks nothing more after a refusal', async () => {
    expect(await nn07.lists!.read(listNet({ [`${shop}/pants/jeans`]: '<html><article>Hello</article></html>' }), 'jeans')).toEqual([]);
    const refused = listNet({ [`${shop}/shirts`]: new FetchProblem('blocked', 'No') });
    await expect(nn07.lists!.read(refused, 'shirt')).rejects.toThrow('No');
    expect(refused.calls).toHaveLength(1);
  });
});
