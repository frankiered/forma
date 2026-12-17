import { describe, expect, test } from 'vitest';
import { STORE_MANIFESTS } from '@/retailers';
import type { StoreManifest } from '@/retailers/contract';
import { readEntry, understood } from '@/server/search/entry';
import { withoutPersonal } from '@/server/search/personal';
import { forStores, parseRequest, providerText, requestMessages, withFilters } from '@/server/search/query';
import { searchFilters } from '@/contract/v1';

const ask = (text: string) => {
  const entry = readEntry(text);
  if (entry.kind !== 'request') throw new Error('expected a request');
  return entry.query;
};
const none = { brand: '', colour: '', composition: '', hem: '', size: '', maxPrice: '', currency: 'USD', inStockOnly: false };

describe('two ways in', () => {
  test.each([
    ['https://www.zara.com/us/en/x-p1.html', 'https://www.zara.com/us/en/x-p1.html'],
    ['www.buckmason.com/products/tee', 'https://www.buckmason.com/products/tee'],
    ['buckmason.com/products/tee', 'https://buckmason.com/products/tee'],
    ['Look at this! https://shop.example/a?b=1 from the app', 'https://shop.example/a?b=1'],
    [`https://shop.example/${'a'.repeat(900)}`, `https://shop.example/${'a'.repeat(900)}`],
  ])('an address: %s', (text, url) => expect(readEntry(text)).toEqual({ kind: 'url', url }));
  test('anything else is a request', () => expect(readEntry('navy tee').kind).toBe('request'));
  test('the sentence full stop is not part of the address', () => expect(readEntry('See https://shop.example/tee.')).toEqual({ kind: 'url', url: 'https://shop.example/tee' }));
});

describe('reading a request', () => {
  test('the example from the brief', () => {
    expect(ask('dark navy fitted cotton tees under $80 with a straight hem')).toMatchObject({ url: null, colours: ['navy'], maxPrice: 80, currency: 'USD', composition: ['cotton'], hem: 'straight', fitWords: ['fitted'], category: 'tshirt', condition: 'any', stores: [], clear: true });
  });
  test.each([
    ['black tee below €50', { maxPrice: 50, currency: 'EUR', colours: ['black'] }],
    ['Buck Mason pima tee size M in stock', { brands: ['Buck Mason'], sizes: ['M'], inStockOnly: true, composition: ['pima'] }],
    ['white or grey t-shirt max 40 usd', { colours: ['white', 'grey'], maxPrice: 40 }],
    ['cashmere sweater', { composition: ['cashmere'], category: 'knitwear' }],
    ['navy polo', { category: 'polo', terms: [] }],
  ])('%s', (text, expected) => expect(ask(text)).toMatchObject(expected));

  test.each([
    ['used navy tee', 'used'], ['vintage white tee', 'used'], ['pre-owned polo', 'used'], ['preloved knit', 'used'], ['second hand jeans', 'used'], ['secondhand tee', 'used'],
    ['vintage wash tee', 'any'], ['navy tee', 'any'], ['brand new navy tee', 'new'], ['navy tee, not used', 'new'], ['new navy tee', 'any'], ['new or used tee', 'any'], ['tee in any condition', 'any'], ['navy tee on Grailed', 'used'], ['navy tee on eBay', 'any'], ['navy tee at THE OUTNET', 'any'],
  ])('condition: %s', (text, condition) => expect(ask(text).condition).toBe(condition));

  test.each([
    ['navy tee at Nordstrom', ['nordstrom'], []], ['Theory tee at Nordstrom', ['nordstrom'], ['Theory']], ['Theory tee', [], ['Theory']], ['tee from Theory', ['theory'], []],
    ['mr porter navy tee', ['mrporter'], []], ['navy tee at Saks or Neiman Marcus', ['saks', 'neimanmarcus'], []], ['tee from Zara, COS and Reiss', ['zara', 'cos', 'reiss'], []],
    ['rag and bone tee', [], ['rag & bone']], ['rag & bone tee', [], ['rag & bone']], ['apc tee', [], ['A.P.C.']], ['j crew tee', [], ['J.Crew']], ['realreal polo', ['therealreal'], []],
    ['tee with clean cuts', [], []], ['Cuts tee', [], ['Cuts']], ['tee from cuts', ['cuts'], []], ['high end tee', [], []], ['tee at END.', ['endclothing'], []],
    ['Asket tee', [], ['Asket']], ['Polo Ralph Lauren tee', [], ['Ralph Lauren']],
  ])('brand or store: %s', (text, stores, brands) => {
    const q = ask(text);
    expect(q.stores).toEqual(stores);
    expect(q.brands).toEqual(brands);
  });
  test('a brand called Polo Ralph Lauren does not turn a tee into a polo', () => expect(ask('Polo Ralph Lauren tee').category).toBe('tshirt'));

  test.each([
    ['tee size M short', ['M'], 'short', null], ['size medium tall tee', ['M'], 'tall', null], ['large tall tee', ['L'], 'tall', null], ['size M short sleeve tee', ['M'], null, null], ['size XL long-sleeve tee', ['XL'], null, null],
    ['short sleeve tee', [], null, null], ['tall length tee size L', ['L'], 'tall', null], ['IT 48 polo', ['48'], null, 'IT'], ['size EU 50 polo', ['50'], null, 'EU'], ['size 48 polo', ['48'], null, null], ["men's tall tee", [], 'tall', null], ['tee in medium', ['M'], null, null],
  ])('sizes and lengths: %s', (text, sizes, length, system) => expect(ask(text)).toMatchObject({ sizes, length, sizeSystem: system }));
});

describe('the sizes of other clothes', () => {
  test.each([
    ['black jeans 32x30', ['32'], '30', null], ['jeans size 32/30', ['32'], '30', null], ['jeans W32 L30', ['32'], '30', null], ['32W x 30L chinos', ['32'], '30', null], ['jeans 33', ['33'], null, null], ['33 waist pants', ['33'], null, null],
    ['chinos waist 33', ['33'], null, null], ['pants 34 waist 32 inseam', ['34'], '32', null], ['size 34 shorts', ['34'], null, null], ['navy chinos 32 under $100', ['32'], null, null], ['pants size IT 48', ['48'], null, null],
    ['blazer 40R', ['40'], null, 'regular'], ['blazer size 40 short', ['40'], null, 'short'], ['navy blazer 42L', ['42'], null, 'long'], ['wool coat 40', ['40'], null, null],
    ['dress shirt 15.5', ['15.5'], null, null], ['white oxford shirt 15.5/34', ['15.5'], '34', null], ['shirt neck 16', ['16'], null, null],
    ['sweater large', ['L'], null, null], ['black jacket size XLarge', ['XL'], null, null], ['green hoodie medium', ['M'], null, null],
  ])('%s', (text, sizes, second, length) => {
    const q = ask(text);
    expect([q.sizes, q.second ?? null, q.length, q.removed, q.unclear]).toEqual([sizes, second, length, [], []]);
    expect(`${providerText(q)} ${JSON.stringify(forStores(q))}`.replace(/"maxPrice":\d+/, '')).not.toMatch(/\d/);
  });
  test.each(['jeans under 80', 'jeans for 60 dollars', 'pants with a waist of 84 cm', 'small logo tee', 'large check shirt', 'medium wash jeans', '90s jacket', 'jacket 100% wool', 'tee 42R'])('%s names no size', (text) => expect(ask(text).sizes).toEqual([]));
  test('a size with its second number fits the filter and comes back from it', () => {
    const u = understood(ask('black jeans 32x30'));
    expect(u.size).toBe('32x30');
    expect(withFilters(ask('black jeans'), { ...none, size: u.size })).toMatchObject({ sizes: ['32'], second: '30' });
    expect(withFilters(ask('black jeans 32x30'), { ...none, size: '34' })).toMatchObject({ sizes: ['34'], second: null });
  });
});

describe('words it does not know', () => {
  test('are named, and still searched as plain words', () => {
    const q = ask('navy kotn tee heavyweight');
    expect(q.terms).toEqual(['kotn', 'heavyweight']);
    expect(q.unclear).toEqual(['kotn']);
    expect(requestMessages(q).join(' ')).toMatch(/“kotn”/);
    expect(requestMessages(q).join(' ')).not.toMatch(/heavyweight/);
  });
  test('a number on its own is named and never sent', () => {
    const q = ask('navy tee 77');
    expect(q.unclear).toEqual(['77']);
    expect(providerText(q)).not.toMatch(/77/);
  });
  test('a request with nothing in it is refused politely', () => {
    for (const text of ['asdf qwer', '???', '12 34', '']) {
      const q = ask(text);
      expect(q.clear).toBe(false);
      expect(requestMessages(q)[0]).toMatch(/could not read/);
    }
    expect(ask('tee').clear).toBe(true);
    expect(ask('COS').clear).toBe(true);
  });
  test('filling in a filter makes it clear', () => expect(withFilters(ask('asdf'), { ...none, colour: 'navy' }).clear).toBe(true));
});

describe('personal details', () => {
  const planted = 'navy tee for a 96 cm chest, 5 ft 9, 160 lb, 38" chest, waist 31, neck measures 15.5, 183cm tall, 42R, mail me at someone@mail.example or +1 305 555 0100, under $60';
  test('are taken out before anything is read', () => {
    const q = ask(planted);
    expect(q.maxPrice).toBe(60);
    expect(q.removed.length).toBeGreaterThanOrEqual(8);
    const sent = `${providerText(q)} ${JSON.stringify(forStores(q))}`;
    for (const word of ['96', '160', '38', '31', '15.5', '183', '42', 'chest', 'waist', 'someone', 'mail.example', '305', '0100']) expect(sent).not.toContain(word);
    expect(requestMessages(q).join(' ')).toMatch(/left out/i);
  });
  test('the message does not repeat them', () => expect(requestMessages(ask(planted)).join(' ')).not.toMatch(/96|someone|305/));
  test('stores and services never get sizes, what was removed, or what was not understood', () => {
    const q = forStores(ask('navy tee size IT 48 short 77 for a 96 cm chest'));
    expect(q).toMatchObject({ sizes: [], length: null, sizeSystem: null, removed: [], unclear: [] });
    expect(providerText(ask('navy tee size IT 48'))).not.toMatch(/48|IT/);
  });
  test('the cleaner leaves ordinary words alone', () => expect(withoutPersonal('navy crew neck tee in stock')).toEqual({ text: 'navy crew neck tee in stock', removed: [] }));
});

describe('filters beside the request', () => {
  test('condition, stores and a size with its length', () => {
    const q = withFilters(ask('navy tee'), { ...none, condition: 'used', stores: ['grailed'], size: 'm short' });
    expect(q).toMatchObject({ condition: 'used', stores: ['grailed'], sizes: ['M'], length: 'short' });
    expect(withFilters(ask('navy tee'), { ...none, size: 'IT 48' })).toMatchObject({ sizes: ['48'], sizeSystem: 'IT' });
  });
  test('the default condition does not undo what the words said', () => expect(withFilters(ask('used navy tee'), { ...none, condition: 'any' }).condition).toBe('used'));
  test('a condition that was picked counts for more than the words', () => expect(withFilters(ask('used navy tee'), { ...none, condition: 'new' }).condition).toBe('new'));
  test('a length from the filter replaces the one in the words', () => expect(withFilters(ask('tee size M short'), { ...none, size: 'L' })).toMatchObject({ sizes: ['L'], length: null }));
  test('what was understood fits the contract', () => {
    const u = understood(withFilters(ask('Theory pima tee under €90 size M tall straight hem in stock at Nordstrom'), none));
    expect(u).toEqual({ brand: 'Theory', colour: '', composition: 'pima', hem: 'straight', size: 'M tall', maxPrice: '90', currency: 'EUR', inStockOnly: true, condition: 'any', stores: ['nordstrom'], category: 'tshirt', fitWords: [] });
    expect(searchFilters.parse(u)).toMatchObject({ brand: 'Theory' });
  });
});

test('reading without the store list still works for adapters and their tests', () => expect(parseRequest('Buck Mason navy tee')).toMatchObject({ brands: ['Buck Mason'], colours: ['navy'] }));
test('a long hostile text is read quickly', () => {
  const at = Date.now();
  for (const text of ['a '.repeat(100_000), '1'.repeat(100_000), 'chest '.repeat(50_000), '@'.repeat(100_000), 'size '.repeat(50_000)]) readEntry(text);
  expect(Date.now() - at).toBeLessThan(1500);
});

describe('everyday wording', () => {
  test('a t shirt written as two words is a tee, and "fit" is no unknown word', () => {
    const q = parseRequest('slim fit black t shirt');
    expect(q).toMatchObject({ category: 'tshirt', fitWords: ['slim'], colours: ['black'], terms: [], unclear: [] });
    expect(parseRequest('white shirt').category).toBe('shirt');
  });
  test('a letter size on its own', () => {
    expect(parseRequest('merino polo XL under 250')).toMatchObject({ sizes: ['XL'], terms: [], unclear: [] });
    expect(parseRequest('navy tee M')).toMatchObject({ sizes: ['M'] });
    expect(parseRequest('navy xxl tee').sizes).toEqual(['2XL']);
    expect(parseRequest("men's tee from H&M").sizes).toEqual([]);
    expect(parseRequest('m&s navy tee').sizes).toEqual([]);
  });
});

test('digits of any script stay out of what is sent', () => {
  for (const text of ['navy tee chest ９６ cm', 'navy tee ٩٦', 'navy tee ９６', 'navy tee ⁹⁶', 'navy tee Ⅻ']) {
    const q = parseRequest(text);
    expect(`${providerText(q)} ${q.terms.join(' ')}`, text).not.toMatch(/\p{N}/u);
  }
});

describe('a brand’s own second-hand shop', () => {
  const used = (id: string, name: string, host: string): StoreManifest => ({ ...STORE_MANIFESTS.find((m) => m.id === 'grailed')!, id, name, hosts: [host], worker: 'USED', condition: 'used', group: 'resale' });
  const stores = [...STORE_MANIFESTS.filter((m) => m.worker !== 'USED'), used('levissecondhand', 'Levi’s SecondHand', 'secondhand.levi.com'), used('arcteryxregear', 'Arc’teryx ReGEAR', 'www.resale.arcteryx.com'), used('carharttreworked', 'Carhartt Reworked', 'reworked.carhartt.com'), used('marrkt', 'Marrkt', 'marrkt.com')];
  const named = (text: string) => { const e = readEntry(text, stores); return e.kind === 'request' ? e.query.stores : null; };
  test('is not named by an everyday word or a brand that its address happens to hold', () => {
    for (const text of ['secondhand leather jacket', 'arcteryx jacket', 'reworked denim shirt', 'resale jeans']) expect(named(text), text).toEqual([]);
  });
  test('is named by its own name', () => {
    expect(named('jacket at Marrkt')).toEqual(['marrkt']);
    expect(named('jeans from Levi’s SecondHand')).toEqual(['levissecondhand']);
  });
});
