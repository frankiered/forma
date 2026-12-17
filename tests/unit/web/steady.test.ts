import { describe, expect, it } from 'vitest';
import { steady } from '@/lib/steady';

const hits = (...urls: string[]) => urls.map((url) => ({ url }));
const order = (before: string[], now: { url: string }[]) => steady(before, now).map((h) => h.url);

describe('results that arrive store by store', () => {
  it('stay where they are when a better one arrives', () => {
    expect(order([], hits('a', 'b'))).toEqual(['a', 'b']);
    expect(order(['a', 'b'], hits('c', 'b', 'd', 'a'))).toEqual(['a', 'b', 'c', 'd']);
  });
  it('leave when the API takes them back, and show once', () => {
    expect(order(['a', 'b', 'c'], hits('c', 'a'))).toEqual(['a', 'c']);
  });
  it('carry the newest facts about each piece', () => {
    expect(steady(['a'], [{ url: 'b', price: 2 }, { url: 'a', price: 1 }])).toEqual([{ url: 'a', price: 1 }, { url: 'b', price: 2 }]);
  });
});
