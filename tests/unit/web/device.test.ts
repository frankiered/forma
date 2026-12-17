import { describe, expect, it } from 'vitest';
import { arrivedSince, deviceOf } from '@/lib/handover';

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
describe('which way of handing a page over fits', () => {
  it('knows phones from computers', () => {
    expect(deviceOf(SAFARI, 5)).toBe('iphone');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130 Mobile Safari/537.36', 5)).toBe('android');
    expect(deviceOf(MAC, 0)).toBe('computer');
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36', 10)).toBe('computer');
  });
  it('sees through an iPad that calls itself a Mac', () => {
    expect(deviceOf(MAC, 5)).toBe('iphone');
  });
});

describe('a page that arrives while its refused link is on screen', () => {
  const refused = { id: 'a', url: 'https://shop.example/tee?color=navy', createdAt: '2026-06-01T10:00:00Z', status: 'failed', productId: null } as const;
  const sent = { id: 'b', url: 'https://shop.example/tee', createdAt: '2026-06-01T10:02:00Z', status: 'done', productId: 'p1' } as const;
  it('is recognized by its address', () => {
    expect(arrivedSince(refused, [refused, sent])).toBe('p1');
  });
  it('can be the same piece of work, when a computer at home opened the page after all', () => {
    expect(arrivedSince(refused, [{ ...refused, status: 'done', productId: 'p9' }])).toBe('p9');
  });
  it('is not mistaken for another page, an older one or one still being read', () => {
    expect(arrivedSince(refused, [{ ...sent, url: 'https://shop.example/polo' }])).toBeNull();
    expect(arrivedSince(refused, [{ ...sent, createdAt: '2026-06-01T09:00:00Z' }])).toBeNull();
    expect(arrivedSince(refused, [{ ...sent, status: 'running', productId: null }])).toBeNull();
  });
});
