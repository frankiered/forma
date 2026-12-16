import { describe, expect, it } from 'vitest';
import { bookmarklet, HTML_CAP, readAddress, readOffer } from '@/lib/bookmarklet';

const shop = 'https://shop.example';
const opener = {} as Window;
const offer = (rest = {}) => ({ origin: shop, source: opener, data: { forma: 'page', nonce: 'n1', url: `${shop}/tee`, html: `<html>${'x'.repeat(60)}</html>` }, ...rest });
const expected = { origin: shop, opener, nonce: 'n1' };

describe('the bookmarklet', () => {
  it('is one javascript address that only speaks to this Forma', () => {
    const code = bookmarklet('https://forma.example');
    expect(code.startsWith('javascript:')).toBe(true);
    expect(decodeURIComponent(code)).toContain("const F='https://forma.example'");
    expect(decodeURIComponent(code)).toContain("open(F+'/import#from='");
    expect(decodeURIComponent(code)).toContain('e.origin!==F');
    expect(decodeURIComponent(code)).not.toContain("'*'");
    expect(code).not.toContain('"');
  });
  it('reads the shop from the address after the hash', () => {
    expect(readAddress(`#from=${encodeURIComponent(shop)}&url=${encodeURIComponent(`${shop}/tee`)}`)).toEqual({ origin: shop, url: `${shop}/tee` });
    expect(readAddress('')).toBeNull();
    expect(readAddress(`#from=${encodeURIComponent(shop)}&url=${encodeURIComponent('https://other.example/tee')}`)).toBeNull();
    expect(readAddress('#from=javascript:alert(1)&url=javascript:alert(1)')).toBeNull();
  });
  it('accepts a page only from the window and shop that asked', () => {
    expect(readOffer(offer(), expected)).toMatchObject({ url: `${shop}/tee` });
    expect(readOffer(offer({ origin: 'https://evil.example' }), expected)).toBeNull();
    expect(readOffer(offer({ source: {} }), expected)).toBeNull();
    expect(readOffer(offer({ data: { ...offer().data, nonce: 'other' } }), expected)).toBeNull();
    expect(readOffer(offer({ data: { ...offer().data, url: 'https://evil.example/tee' } }), expected)).toBeNull();
    expect(readOffer(offer({ data: { ...offer().data, html: 'x'.repeat(HTML_CAP + 1) } }), expected)).toBeNull();
    expect(readOffer(offer({ data: 'page' }), expected)).toBeNull();
  });
});
