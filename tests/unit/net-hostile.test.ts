import { expect, test } from 'vitest';
import { isPublicAddress } from '@/server/net/addresses';
import { robotsAllow } from '@/server/net/robots';

const rules = (...lines: string[]) => ['User-agent: *', ...lines].join('\n');

test('a hostile robots file cannot stall the reader', () => {
  const started = performance.now();
  expect(robotsAllow(rules(`Disallow: /${'*a'.repeat(40)}$`), `/${'a'.repeat(1800)}b`)).toBe(true);
  expect(performance.now() - started).toBeLessThan(200);
}, 10_000);
test('stars and the end sign keep their meaning', () => {
  const no = (rule: string, path: string) => expect([rule, path, robotsAllow(rules(`Disallow: ${rule}`), path)]).toEqual([rule, path, false]);
  const yes = (rule: string, path: string) => expect([rule, path, robotsAllow(rules(`Disallow: ${rule}`), path)]).toEqual([rule, path, true]);
  no('/cart', '/cart/1'); no('/*.json$', '/a/b.json'); no('/*?sort=', '/tees?sort=new'); no('/a*b*c', '/a1b2c3'); no('/p$', '/p'); no('/a*', '/a'); no('*/private', '/x/private');
  yes('/*.json$', '/a.json?x=1'); yes('/p$', '/p/1'); yes('/a*bc$', '/abcbcx'); yes('/ab*ba$', '/aba'); yes('/cart', '/shop/cart');
});
test('the longest rule wins, and Allow wins a tie', () => {
  expect(robotsAllow(rules('Disallow: /shop', 'Allow: /shop/tees'), '/shop/tees/1')).toBe(true);
  expect(robotsAllow(rules('Disallow: /shop', 'Allow: /shop'), '/shop')).toBe(true);
});
test('addresses that are not on the open internet are refused', () => {
  for (const a of ['::7f00:1', '::10.0.0.1', 'fec0::1', 'feff::1', '::1', '::', '::ffff:10.0.0.1', '64:ff9b::a00:1', 'fd00::1', 'fe80::1', '10.0.0.1', 'nonsense']) expect([a, isPublicAddress(a)]).toEqual([a, false]);
  for (const a of ['2606:4700::1111', '2a00:1450:4001::200e', '1.1.1.1']) expect([a, isPublicAddress(a)]).toEqual([a, true]);
});
