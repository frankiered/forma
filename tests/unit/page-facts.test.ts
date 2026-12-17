import * as cheerio from 'cheerio';
import { describe, expect, test } from 'vitest';
import { compositionFrom, countryFrom, plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { looksLikeBotCheck } from '@/server/net/check';

const script = (size: number) => `<script>var a="${'x7Kq'.repeat(size / 4)}";</script>`;
describe('security pages that answer 200', () => {
  test('a very long script with no page behind it', () => {
    expect(looksLikeBotCheck(`<!doctype html><html><head><title></title></head><body><script>window['istlWasHere'] = true;</script>${script(200_000)}</body></html>`)).toBe(true);
    expect(looksLikeBotCheck(`<html><head><title>Just a moment...</title></head><body>${script(80_000)}</body></html>`)).toBe(true);
    expect(looksLikeBotCheck(`<html><head><title>Client Challenge</title></head><body>${script(2_000)}</body></html>`)).toBe(true);
  });
  test('a real long page that carries the same script is still a page', () => {
    const words = '<p>Heavyweight cotton tee with a straight hem and a ribbed collar.</p>'.repeat(60);
    expect(looksLikeBotCheck(`<html><head><title>Tee</title></head><body><script>/* challenge-platform */</script>${script(200_000)}${words}</body></html>`)).toBe(false);
  });
  test('an app shell without a security check is not called one', () => expect(looksLikeBotCheck(`<html><head><title>Shop</title></head><body><div id="root"></div>${script(200_000)}</body></html>`)).toBe(false));
});

describe('fabric', () => {
  test.each([
    ['Shell: 36% wool/26% polyamide/18% alpaca/18% viscose/2% elastane', '36% wool/26% polyamide/18% alpaca/18% viscose/2% elastane'],
    ['60% Cotton, 30% Acrylic, 10% Mohair. Dry clean.', '60% Cotton, 30% Acrylic, 10% Mohair'],
    ['70% cupro 30% cotton', '70% cupro 30% cotton'],
    ['100% baby alpaca', '100% baby alpaca'],
    ['60% combed ringspun cotton/40% polyester', '60% combed ringspun cotton/40% polyester'],
    ['62% polyester, 33% cotton, & 5% spandex', '62% polyester, 33% cotton, & 5% spandex'],
    ['50% TENCEL™ Lyocell and 50% long-staple cotton', '50% TENCEL™ Lyocell and 50% long-staple cotton'],
    ['100% cotton 95% cotton, 5% elastane rib', '100% cotton'],
    ['crafted using 100% OCS-certified organic cotton, this', '100% OCS-certified organic cotton'],
  ])('%s', (text, whole) => expect(compositionFrom(text)).toBe(whole));
  // Half a fabric would pass for a whole one.
  test.each(['50% cotton, 50% unobtainium', '60% cotton, 30% wool', '100% of our cotton is organic', 'at least 95% certified organic cotton', '30% off all cotton', '100% satisfaction, cotton tees'])('a fabric that does not add up to 100 is not given as complete: %s', (text) => expect(compositionFrom(text)).toBe(''));
  test('two parts of a garment keep the first whole one', () => expect(compositionFrom('Body: 100% cotton. Rib: 95% cotton, 5% elastane')).toBe('100% cotton'));
  test('a rounded label still counts', () => expect(compositionFrom('33% cotton, 33% modal, 33% polyester')).toBe('33% cotton, 33% modal, 33% polyester'));
});

describe('codes in standard product data', () => {
  const read = (node: object) => linkedProduct(cheerio.load(`<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Tee', ...node })}</script>`), 'https://shop.example/tee')!;
  test('a barcode, a maker code and a stock number stay apart', () => {
    const p = read({ sku: 'ST-1', mpn: 'AB123', gtin13: '4006381333931', offers: { '@type': 'Offer', price: 40, priceCurrency: 'USD' }, size: 'M' });
    expect(p).toMatchObject({ sku: 'ST-1', mpn: 'AB123' });
    expect(p.variants[0]!.gtin).toBe('4006381333931');
  });
  test('a product wrapped in a page record is found', () => {
    const wrapped = linkedProduct(cheerio.load(`<script type="application/ld+json">${JSON.stringify({ '@type': 'WebPage', mainEntity: { '@type': 'Product', name: 'Wrapped tee' } })}</script>`), 'https://shop.example/tee');
    expect(wrapped?.name).toBe('Wrapped tee');
  });
  test('a barcode with a wrong check digit is not a barcode', () => expect(read({ gtin13: '4006381333932', size: 'M' }).variants[0]!.gtin).toBeUndefined());
  test('no code means none', () => expect(read({ size: 'M' })).toMatchObject({ sku: '', mpn: '' }));
  test('each size has its own barcode', () => {
    const p = read({ '@type': 'ProductGroup', hasVariant: [{ '@type': 'Product', size: 'S', gtin: '4006381333931' }, { '@type': 'Product', size: 'M', gtin12: '036000291452' }] });
    expect(p.variants.map((v) => v.gtin)).toEqual(['4006381333931', '036000291452']);
  });
});

describe('plain text', () => {
  test('lines and list items stay apart', () => {
    expect(plain('<p>Semi slim-fit<br>50% cotton, 50% modal<br/>Round neck</p><ul><li>Soft</li><li>Light</li></ul>')).toBe('Semi slim-fit 50% cotton, 50% modal Round neck Soft Light');
  });
  test('words split only by styling stay whole', () => {
    expect(plain('Cot<b>ton</b> tee, a < b')).toBe('Cotton tee, a < b');
  });
});

describe('country in an address', () => {
  test.each([['/us/en/a', 'US'], ['/en/us/shop/a', 'US'], ['/en_US/a.html', 'US'], ['/it_IT/a.html', 'IT'], ['/en-gb/products/a', 'GB'], ['/us/product/1', 'US'], ['/fr/fr/a', 'FR'], ['/en/a', ''], ['/products/a', ''], ['/', '']])('%s', (path, country) => {
    expect(countryFrom(`https://shop.example${path}`)).toBe(country);
  });
});
