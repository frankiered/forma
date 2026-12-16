import { describe, expect, test } from 'vitest';
import { openPageStore } from '@/retailers/open-page';

const at = '2026-12-16T12:00:00.000Z';
const page = (product: object | null, extra = '') => `<html><head>${product ? `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', ...product })}</script>` : ''}${extra}</head><body><h1>Heading</h1><p>Made with care.</p></body></html>`;
const many = openPageStore({ id: 'manyshop', label: 'Many Shop', host: 'many.example', item: /-(\d{5,})\.html$/ });
const one = openPageStore({ id: 'onehouse', label: 'One House', host: 'one.example', brand: 'One House' });
const read = (store: typeof many, html: string, url = 'https://many.example/p/tee-12345.html') => store.parse([{ url, text: html, kind: 'page' }], url, at);
const tee = { name: 'Plain tee', brand: { '@type': 'Brand', name: 'Maker' }, sku: 'S-1', size: 'M', color: 'navy', material: '100% cotton', offers: { '@type': 'Offer', price: 90, priceCurrency: 'USD', availability: 'https://schema.org/InStock' } };

describe('a page the person has open, at a shop that refuses tools', () => {
  test('never fetches', () => expect(many.read).toBeUndefined());
  test('keeps the maker, the shop and the shop number apart', () => expect(read(many, page(tee))).toMatchObject({ retailer: 'manyshop', brand: 'Maker', title: 'Plain tee', reference: '12345', composition: '100% cotton' }));
  test('the shop is never the maker', () => {
    expect(read(many, page({ ...tee, brand: 'MANY SHOP' })).brand).toBe('');
    expect(read(many, page({ ...tee, brand: undefined }, '<meta property="og:site_name" content="Many Shop">')).brand).toBe('');
    expect(read(one, page({ ...tee, brand: undefined })).brand).toBe('One House');
  });
  test('a length option is not part of the size', () => {
    const sizes = ['M Short', 'M', 'XL Tall', '42R', '48', 'Small Petite'].map((size) => ({ '@type': 'Product', size, offers: tee.offers }));
    expect(read(many, page({ ...tee, '@type': 'ProductGroup', hasVariant: sizes })).variants.map((v) => [v.size, v.length])).toEqual([['M', 'Short'], ['M', undefined], ['XL', 'Tall'], ['42', 'Regular'], ['48', undefined], ['Small', 'Petite']]);
  });
  test('a maker code counts only when the page names it', () => {
    expect(read(many, page({ ...tee, mpn: 'AB-900' })).styleCode).toBe('AB-900');
    expect(read(many, page({ ...tee, mpn: 'S-1' })).styleCode).toBeUndefined();
    expect(read(many, `${page(tee)}<p>Designer style code: XK77-2</p>`).styleCode).toBe('XK77-2');
    expect(read(many, `${page(tee)}<p>Item 99881</p>`).styleCode).toBeUndefined();
  });
  test('a missing price is no price', () => {
    const p = read(one, page({ ...tee, offers: { '@type': 'Offer', availability: 'https://schema.org/InStock' } }));
    expect(p.variants[0]!.price).toBeNull();
    expect(p.notes.join(' ')).toContain('no price');
  });
  test('standard page tags fill in when there is no product data', () => {
    const p = read(many, page(null, '<meta property="og:type" content="product"><meta property="og:title" content="Boxy tee"><meta property="product:price:amount" content="55.00"><meta property="product:price:currency" content="USD">'));
    expect(p).toMatchObject({ title: 'Boxy tee' });
    expect(p.variants[0]).toMatchObject({ price: 55, currency: 'USD', availability: 'unknown' });
  });
  test('a page without a product says so and claims nothing', () => {
    const p = read(many, '<html><body><h1>Sign in</h1></body></html>');
    expect(p).toMatchObject({ retailer: '', title: '', brand: '', variants: [] });
    expect(p.notes.join(' ')).toContain('no product data');
  });
  test('a page that still shows another product is not read as this one', () => {
    const p = read(many, page(tee, '<link rel="canonical" href="https://many.example/p/other-99999.html">'));
    expect(p.variants).toEqual([]);
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toContain('another product');
  });
  test('facts come from this product, not from the others on the page', () => {
    const bare = { ...tee, material: undefined };
    const body = (own: string) => page(bare).replace('<h1>Heading</h1>', `<nav>100% silk scarves</nav><h1>Plain tee</h1><p>${own}</p><h2>You may also like</h2><p>Linen tee, 100% linen, curved hem</p>`);
    expect(read(many, body('Soft and heavy.'))).toMatchObject({ composition: '', hemType: 'unknown' });
    expect(read(many, body('Made of 100% cotton with a straight hem.'))).toMatchObject({ composition: '100% cotton', hemType: 'straight' });
  });
  test('tracking goes, but a product number in the query stays', () => {
    expect(many.canonical(new URL('https://many.example/p/tee-12345.html?utm_source=x&color=2#top'))).toBe('https://many.example/p/tee-12345.html');
    const q = openPageStore({ id: 'q', label: 'Q', host: 'q.example', keep: ['ID'], item: /[?&]ID=(\d+)/ });
    expect(q.canonical(new URL('https://q.example/shop/product/tee?ID=77&utm_source=x'))).toBe('https://q.example/shop/product/tee?ID=77');
    expect(q.parse([{ url: 'https://q.example/shop/product/tee?ID=77', text: page(tee), kind: 'page' }], 'https://q.example/shop/product/tee?ID=77', at).reference).toBe('77');
  });
});
