import { describe, expect, it } from 'vitest';
import { afterSignIn, sharedLink } from '@/lib/links';

describe('a link shared from another app', () => {
  it('is found wherever the sharing app put it', () => {
    expect(sharedLink(new URLSearchParams({ url: 'https://shop.example/tee' }))).toBe('https://shop.example/tee');
    expect(sharedLink(new URLSearchParams({ text: 'Look: https://shop.example/tee', title: 'A tee' }))).toBe('https://shop.example/tee');
    expect(sharedLink(new URLSearchParams({ title: 'https://shop.example/tee' }))).toBe('https://shop.example/tee');
    expect(sharedLink(new URLSearchParams({ text: 'just words' }))).toBeNull();
  });
});

describe('where signing in leads', () => {
  it('goes back to the page that asked', () => {
    expect(afterSignIn('?next=%2Fsaved', '', null)).toBe('/saved');
    expect(afterSignIn('', '', null)).toBe('/');
    expect(afterSignIn('?next=https%3A%2F%2Fevil.example', '', null)).toBe('/');
  });
  it('keeps what the shop bookmark put after the hash', () => {
    expect(afterSignIn('', '#from=https%3A%2F%2Fshop.example&url=x', null)).toBe('/import#from=https%3A%2F%2Fshop.example&url=x');
    expect(afterSignIn('?next=%2Fimport', '#from=https%3A%2F%2Fshop.example&url=x', null)).toBe('/import#from=https%3A%2F%2Fshop.example&url=x');
  });
  it('returns to a link that has been waiting, unless another page was asked for', () => {
    expect(afterSignIn('', '', 'https://shop.example/tee')).toBe('/share');
    expect(afterSignIn('?next=%2Fwardrobe', '', 'https://shop.example/tee')).toBe('/wardrobe');
  });
});
