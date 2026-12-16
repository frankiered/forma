import { describe, expect, test } from 'vitest';
import { groupOffers } from '@/server/matching/offers';
import { sameProduct, type Listing } from '@/server/matching/same';
import { shareMeasurements } from '@/server/matching/share';
import { searchTermsFor } from '@/server/matching/terms';
import type { ParsedMeasurement, ParsedVariant } from '@/server/import/types';
import type { MatchingPort } from '@/server/services/ports';

const variant = (over: Partial<ParsedVariant> = {}): ParsedVariant => ({ colour: 'Navy', size: 'M', price: 45, currency: 'USD', availability: 'in_stock', note: '', url: '', ...over });
const number = (over: Partial<ParsedMeasurement> = {}): ParsedMeasurement => ({ size: 'M', field: 'chest', cm: 52, originalValue: 52, originalUnit: 'cm', method: 'flat_retailer', landmark: 'same', reliability: 'retailer_product', excerpt: 'Chest 52 cm', ...over });
const listing = (id: string, over: Partial<Listing> = {}): Listing => ({
  id, retailer: 'generic', url: `https://${id}.example/tee`, title: 'Plain Heavy Tee', brand: 'Example Goods', reference: '', category: 'tshirt', country: 'US', currency: 'USD', composition: '100% cotton', cut: 'standard', hemType: 'straight', fitText: '', imageUrl: null,
  variants: [variant()], measurements: [], bodyRanges: [], evidence: [], notes: [], rejected: [], fetchedAt: '2026-12-16T00:00:00Z', ...over,
});
const styled = (id: string, over: Partial<Listing> = {}) => listing(id, { styleCode: 'EG-1042', ...over });
const GTIN = '4006381333931';
const verdict = (a: Listing, b: Listing) => {
  const [one, two] = [sameProduct(a, b), sameProduct(b, a)];
  expect(two.verdict).toBe(one.verdict);
  expect(one.reasons.length).toBeGreaterThan(0);
  return one;
};

describe('proof', () => {
  test('brand, style code and a clear color', () => expect(verdict(styled('a'), styled('b', { brand: 'EXAMPLE GOODS', styleCode: 'eg 1042' }))).toMatchObject({ verdict: 'same', proof: 'style', colours: ['Navy'] }));
  test('brand, style code and color code, whatever the shops call the color', () => {
    const [a, b] = [styled('a', { variants: [variant({ colour: 'Deep Sea', colourCode: '410' })] }), styled('b', { variants: [variant({ colour: 'Blue', colourCode: '410' })] })];
    expect(verdict(a, b)).toMatchObject({ verdict: 'same', proof: 'style' });
  });
  test('the same barcode, also as UPC and EAN', () => {
    const gtin = (code: string) => ({ variants: [variant({ gtin: code })] });
    expect(verdict(listing('a', gtin(GTIN)), listing('b', { ...gtin(`0${GTIN}`), title: 'Another name' }))).toMatchObject({ verdict: 'same', proof: 'barcode' });
    expect(verdict(listing('a', gtin('036000291452')), listing('b', gtin('0036000291452'))).proof).toBe('barcode');
  });
  test.each([['wrong check digit', '4006381333932'], ['a shop’s own code', '2001234567893'], ['a shop’s own UPC', '412345678903'], ['zeros', '0000000000000'], ['too short', '12345'], ['words', 'not a code']])('not a barcode: %s', (_, code) => {
    const own = { variants: [variant({ gtin: code })] };
    expect(verdict(listing('a', { ...own, title: 'One' }), listing('b', { ...own, title: 'Two things' })).proof).toBeNull();
  });
});

describe('not enough', () => {
  test('a store’s own stock number', () => expect(verdict(listing('a', { reference: '778899' }), listing('b', { reference: '778899' })).verdict).not.toBe('same'));
  test('the same title, fabric and color', () => {
    const r = verdict(listing('a'), listing('b'));
    expect(r).toMatchObject({ verdict: 'alternative', proof: null, supports: false });
    expect(r.reasons.join(' ')).toMatch(/name.*not proof/i);
  });
  test('a style code from another brand', () => expect(verdict(styled('a'), styled('b', { brand: 'Other Brand' })).verdict).toBe('different'));
  test('a brand that only looks alike', () => expect(verdict(styled('a', { brand: 'Polo Ralph Lauren' }), styled('b', { brand: 'Ralph Lauren' })).verdict).not.toBe('same'));
  test('no brand', () => expect(verdict(styled('a', { brand: '' }), styled('b', { brand: '' })).verdict).not.toBe('same'));
  test('a style code that could be anything', () => { for (const styleCode of ['TEE', '12', 'M']) expect(verdict(styled('a', { styleCode }), styled('b', { styleCode })).proof, styleCode).toBeNull(); });
  test.each(['Blue', 'Multi', 'Light Blue', 'Grey', 'Assorted', ''])('the color "%s"', (colour) => {
    const r = verdict(styled('a', { variants: [variant({ colour })] }), styled('b', { variants: [variant({ colour })] }));
    expect(r).toMatchObject({ verdict: 'alternative', proof: null });
    expect(r.reasons.join(' ')).toMatch(/color/i);
  });
  test('another color of the same style', () => expect(verdict(styled('a'), styled('b', { variants: [variant({ colour: 'Ecru' })] })).verdict).toBe('alternative'));
  test('one name, two color codes', () => {
    const two = styled('a', { variants: [variant({ colourCode: '410' }), variant({ colourCode: '412', size: 'L' })] });
    expect(verdict(two, styled('b')).verdict).toBe('alternative');
    expect(verdict(styled('a', { variants: [variant({ colourCode: '410' })] }), styled('b', { variants: [variant({ colourCode: '412' })] })).verdict).toBe('alternative');
  });
  test('nothing in common', () => expect(verdict(listing('a'), listing('b', { brand: 'Other', title: 'Wool Jumper', category: 'knitwear' })).verdict).toBe('different'));
});

describe('a contradiction turns proof into an alternative', () => {
  test.each<[string, Partial<Listing>, RegExp]>([
    ['fabric', { composition: '95% cotton, 5% elastane' }, /fabric/i], ['fabric share', { composition: '60% cotton 40% polyester' }, /fabric/i], ['hem', { hemType: 'curved' }, /hem/i], ['cut', { cut: 'unusual' }, /cut/i], ['garment', { category: 'polo' }, /garment/i],
    ['season', { season: 'FW26' }, /season/i], ['length option', { variants: [variant({ length: 'Short' })] }, /length/i], ['length in the size', { variants: [variant({ size: 'M Short' })] }, /length/i], ['size system', { variants: [variant({ size: 'IT 48' })] }, /size/i],
    ['made to measure', { title: 'Plain Heavy Tee, made to measure' }, /altered|made for/i],
  ])('%s', (_, over, why) => {
    const r = verdict(styled('a', { season: 'SS26' }), styled('b', { season: 'Spring/Summer 2026', ...over }));
    expect(r.verdict).toBe('alternative');
    expect(r.reasons.join(' ')).toMatch(why);
  });
  test('two systems that are both named', () => expect(verdict(styled('a', { variants: [variant({ size: 'IT 48' })] }), styled('b', { variants: [variant({ size: 'US 38' })] })).verdict).toBe('alternative'));
  test('one barcode on two sizes or two brands', () => {
    expect(verdict(listing('a', { variants: [variant({ gtin: GTIN })] }), listing('b', { variants: [variant({ gtin: GTIN, size: 'L' })] })).verdict).toBe('alternative');
    expect(verdict(listing('a', { variants: [variant({ gtin: GTIN })] }), listing('b', { brand: 'Other', variants: [variant({ gtin: GTIN })] })).verdict).toBe('alternative');
  });
  test('two barcodes for the same size and color', () => expect(verdict(styled('a', { variants: [variant({ gtin: GTIN })] }), styled('b', { variants: [variant({ gtin: '036000291452' })] })).verdict).toBe('alternative'));
  test('what only one page says is mentioned, not held against it', () => {
    const r = verdict(styled('a'), styled('b', { composition: '', hemType: 'unknown' }));
    expect(r.verdict).toBe('same');
    expect(r.reasons.join(' ')).toMatch(/only one page/i);
  });
  test('different words for the same fabric agree', () => expect(verdict(styled('a', { composition: '95% Cotton, 5% Elastane' }), styled('b', { composition: '95% organic cotton 5% spandex' })).verdict).toBe('same'));
  test('garment-washed is a fabric finish, not a washed piece', () => expect(verdict(styled('a', { title: 'Garment-Washed Tee' }), styled('b', { title: 'Garment Washed Tee', fitText: 'A vintage wash and a worn-in feel.' })).verdict).toBe('same'));
});

describe('single items', () => {
  test.each<[string, Partial<Listing>]>([['used', { condition: 'used' }], ['washed', { notes: ['Has been washed twice.'] }], ['altered', { fitText: 'Altered at the sides.' }], ['custom', { title: 'Plain Heavy Tee, custom made' }], ['sold one-off', { sold: true }], ['a resale shop', { retailer: 'grailed' }]])('%s', (_, over) => {
    const r = verdict(styled('a'), styled('b', over));
    expect(r).toMatchObject({ verdict: 'alternative', proof: 'style', supports: true });
  });
  test('two used pieces of one style are two pieces', () => expect(verdict(styled('a', { condition: 'used' }), styled('b', { condition: 'used' })).verdict).toBe('alternative'));
  test('a seller’s numbers are supporting only', () => {
    const r = shareMeasurements(styled('a', { condition: 'used', measurements: [number({ cm: 50, originalValue: 50 })] }), styled('b'));
    expect(r.copied).toEqual([]);
    expect(r.supporting).toMatchObject([{ cm: 50, sourceUrl: 'https://a.example/tee' }]);
  });
});

describe('sharing measurements', () => {
  const from = (measurements: Listing['measurements'], over: Partial<Listing> = {}) => styled('a', { measurements, ...over });
  test('copies with the first source and without price or stock', () => {
    const r = shareMeasurements(from([number()]), styled('b', { variants: [variant({ price: 99, availability: 'out_of_stock' })] }));
    expect(r.copied).toEqual([{ size: 'M', field: 'chest', cm: 52, originalValue: 52, originalUnit: 'cm', method: 'flat_retailer', landmark: 'same', reliability: 'retailer_product', excerpt: 'Chest 52 cm', sourceUrl: 'https://a.example/tee', store: 'a.example' }]);
    expect(JSON.stringify(r)).not.toMatch(/price|availability|currency|stock|45|99/i);
  });
  test('a number that was copied before keeps its first source', () => {
    const r = shareMeasurements(from([{ ...number(), sourceUrl: 'https://maker.example/tee', store: 'Maker' }]), styled('b'));
    expect(r.copied).toMatchObject([{ sourceUrl: 'https://maker.example/tee', store: 'Maker' }]);
  });
  test('only between listings proven the same', () => {
    for (const to of [listing('b'), styled('b', { hemType: 'curved' }), styled('b', { brand: 'Other' }), styled('b', { variants: [variant({ colour: 'Ecru' })] })]) expect(shareMeasurements(from([number()]), to)).toMatchObject({ copied: [], supporting: [] });
  });
  test('only finished measurements from the shop’s own product page', () => {
    for (const bad of [{ reliability: 'retailer_generic' }, { reliability: 'manual' }, { reliability: 'owner_measured' }, { origin: 'ai' }, { origin: 'manual' }, { origin: 'paste' }] as const) expect(shareMeasurements(from([{ ...number(), ...bad }]), styled('b')).copied, JSON.stringify(bad)).toEqual([]);
  });
  test('M, M Regular and M Short are three sizes', () => {
    const sizes = [variant({ size: 'M' }), variant({ size: 'M', length: 'Short' }), variant({ size: 'L' })];
    const r = shareMeasurements(from([number({ size: 'M Short', cm: 50 }), number({ size: 'M', cm: 52 }), number({ size: 'M Regular', cm: 53 }), number({ size: 'S', cm: 48 })], { variants: sizes }), styled('b', { variants: sizes }));
    expect(r.copied.map((m) => [m.size, m.cm])).toEqual([['M Short', 50], ['M', 52]]);
  });
  test('the size takes the name the other shop uses', () => expect(shareMeasurements(from([number({ size: 'Medium' })]), styled('b')).copied[0]!.size).toBe('M'));
  test('a conflict shows both and copies neither', () => {
    const r = shareMeasurements(from([number()]), styled('b', { measurements: [number({ cm: 55, originalValue: 55 })] }));
    expect(r.copied).toEqual([]);
    expect(r.conflicts).toMatchObject([{ size: 'M', field: 'chest', values: [{ cm: 52, sourceUrl: 'https://a.example/tee' }, { cm: 55, sourceUrl: 'https://b.example/tee' }] }]);
    expect(JSON.stringify(r)).not.toContain('53.5');
  });
  test('two numbers on one page are a conflict too', () => {
    const r = shareMeasurements(from([number(), number({ cm: 55, originalValue: 55 })]), styled('b'));
    expect(r.copied).toEqual([]);
    expect(r.conflicts).toHaveLength(1);
  });
  test('a number both already have is not repeated', () => expect(shareMeasurements(from([number()]), styled('b', { measurements: [number({ cm: 52.2 })] }))).toMatchObject({ copied: [], conflicts: [] }));
  test('the backend’s port is met', () => {
    const port: MatchingPort = { shareMeasurements };
    expect(port.shareMeasurements(styled('a', { measurements: [number()] }), styled('b')).copied).toHaveLength(1);
  });
});

describe('offers', () => {
  test('apart by seller, currency, condition and stock', () => {
    const groups = groupOffers([
      listing('a', { variants: [variant(), variant({ size: 'L', price: 40 }), variant({ size: 'S', availability: 'out_of_stock' }), variant({ currency: 'EUR', price: 10 })] }), listing('b', { seller: 'Corner Shop', variants: [variant({ price: 30 })] }),
      listing('c', { condition: 'used', variants: [variant({ price: 12 })] }), listing('d', { condition: 'used', url: 'https://c.example/2', variants: [variant({ price: 14 })] }),
    ]);
    expect(groups.map((g) => [g.seller, g.currency, g.condition, g.availability, g.from, g.offers.length])).toEqual([
      ['a.example', 'EUR', 'unknown', 'in_stock', 10, 1], ['Corner Shop', 'USD', 'unknown', 'in_stock', 30, 1], ['a.example', 'USD', 'unknown', 'in_stock', 40, 2], ['c.example', 'USD', 'used', 'in_stock', 12, 1], ['c.example', 'USD', 'used', 'in_stock', 14, 1], ['a.example', 'USD', 'unknown', 'out_of_stock', 45, 1],
    ]);
  });
  test('a sold piece is gone, an unknown price stays unknown', () => {
    const [g] = groupOffers([listing('a', { sold: true, variants: [variant({ price: null })] })]);
    expect(g).toMatchObject({ availability: 'out_of_stock', from: null });
  });
  test('nothing in, nothing out', () => expect(groupOffers([])).toEqual([]));
});

describe('finding the same style elsewhere', () => {
  test('brand, style code and color code', () => expect(searchTermsFor(styled('a', { variants: [variant({ colourCode: '410' }), variant({ colourCode: '410', size: 'L' })] }))).toEqual({ text: 'Example Goods EG-1042 410', exact: true }));
  test('two colors: no color is picked', () => expect(searchTermsFor(styled('a', { variants: [variant({ colourCode: '410' }), variant({ colour: 'Ecru', colourCode: '100' })] })).text).toBe('Example Goods EG-1042'));
  test('without a style code it is only a name', () => expect(searchTermsFor(listing('a', { title: 'Example Goods Plain Heavy Tee' }))).toEqual({ text: 'Example Goods Plain Heavy Tee Navy', exact: false }));
  test('nothing personal, no size, no price', () => {
    const planted = { ...styled('a', { title: 'Tee chest 96 cm, mail planted@person.example', measurements: [number({ cm: 54.4 })], notes: ['planted-note'] }), body: 'planted-body', wardrobe: ['planted-tee'], feedback: 'planted', userId: 'planted-id' };
    for (const p of [planted, { ...planted, styleCode: undefined }]) expect(searchTermsFor(p).text).not.toMatch(/planted|person|96|54\.4|\bM\b|45/);
  });
  test('page text cannot carry search commands or markup', () => {
    const { text } = searchTermsFor(listing('a', { title: '<b>Tee</b> site:evil.example "x" OR -shop \n\n inurl:admin', brand: 'Ex`ample' }));
    expect(text).not.toMatch(/[<>"`:\n]/);
    expect(text.length).toBeLessThanOrEqual(120);
  });
});

test('hostile text is compared quickly and never throws', () => {
  const long = { title: 'a '.repeat(20_000), composition: '1% a '.repeat(10_000), fitText: 'custom '.repeat(20_000), brand: 'é'.repeat(10_000), styleCode: '-'.repeat(20_000), season: 'x'.repeat(10_000), variants: Array.from({ length: 400 }, (_, i) => variant({ size: `${i}`, colour: `c${i}`, gtin: '9'.repeat(500) })) };
  const at = Date.now();
  sameProduct(listing('a', long), listing('b', long));
  shareMeasurements(listing('a', { ...long, url: 'not an address' }), listing('b', { ...long, url: '' }));
  groupOffers([listing('a', { ...long, url: 'not an address' })]);
  searchTermsFor(listing('a', long));
  expect(Date.now() - at).toBeLessThan(1500);
});
