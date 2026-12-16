import { describe, expect, test } from 'vitest';
import { parseRequest, withFilters } from '@/server/search/query';

describe('filters beside the request', () => {
  const none = { brand: '', colour: '', composition: '', hem: '', size: '', maxPrice: '', currency: 'USD', inStockOnly: false };
  test('a filter replaces what the words said', () => {
    const q = withFilters(parseRequest('navy tee under $80'), { ...none, colour: 'black', maxPrice: '60', hem: 'straight', size: 'M', inStockOnly: true });
    expect(q).toMatchObject({ colours: ['black'], maxPrice: 60, hem: 'straight', sizes: ['M'], inStockOnly: true });
  });
  test('an empty filter leaves the request alone', () => expect(withFilters(parseRequest('navy tee under $80'), none)).toMatchObject({ colours: ['navy'], maxPrice: 80, currency: 'USD' }));
  test('body numbers cannot enter through a filter', () => {
    const q = withFilters(parseRequest('tee'), { ...none, brand: 'COS, 101 cm chest', composition: 'cotton 101', colour: 'navy 46' });
    expect(JSON.stringify(q)).not.toMatch(/101|46/);
    expect(q.brands[0]).toBe('COS');
  });
});
