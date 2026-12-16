import { describe, expect, test } from 'vitest';
import { localDay } from '@/domain/words';
import { evaluateSize } from '@/engine/evaluate';
import type { HemType } from '@/engine/types';
import { matchFilters } from '@/server/search/filters';
import { parseRequest, withFilters, type FilterInput } from '@/server/search/query';
import { CTX, IDEAL_LOW, garment } from '../../fixtures/garments';

describe('search wording', () => {
  const none: FilterInput = { brand: '', colour: '', composition: '', hem: '', size: '', maxPrice: '', currency: 'USD', inStockOnly: false };
  const facts = (composition: string) => ({ brand: 'A', title: 'Tee', composition, hemType: 'unknown' as const, variants: [] });
  test('the saved price cap steps aside for a price in the sentence', () => {
    const saved = { maxPrice: 80, currency: 'USD' };
    expect(withFilters(parseRequest('navy tee under $50'), none, saved).maxPrice).toBe(50);
    expect(withFilters(parseRequest('navy tee'), none, saved).maxPrice).toBe(80);
    expect(withFilters(parseRequest('navy tee under $50'), { ...none, maxPrice: '60' }, saved).maxPrice).toBe(60);
  });
  test('100% cotton means only cotton', () => {
    const q = parseRequest('100% cotton tee');
    expect(matchFilters(facts('100% cotton'), q).status).toBe('confirmed');
    expect(matchFilters(facts('100% pima cotton'), q).status).toBe('confirmed');
    expect(matchFilters(facts('60% polyester, 40% cotton'), q).status).toBe('excluded');
    expect(matchFilters(facts('Cotton'), q).status).toBe('possible');
    expect(matchFilters(facts('60% polyester, 40% cotton'), parseRequest('cotton tee')).status).toBe('confirmed');
  });
  test.each(['tee with length under 72 cm', 'tee under 72cm long', 'tee under 28 in'])('"%s" is not a price', (text) => expect(parseRequest(text).maxPrice).toBeNull());
  test.each([['tee under $72', 72], ['tee under 72.50', 72.5], ['tee under 72 in navy', 72]])('"%s" is a price', (text, cap) => expect(parseRequest(text).maxPrice).toBe(cap));
});

describe('your stated hem preference', () => {
  const flags = (hemType: HemType, preferredHem?: HemType) => evaluateSize(garment(IDEAL_LOW, { hemType }), { ...CTX, preferredHem }).flags.map((f) => f.text).join(' ');
  test('is what the hem note refers to', () => {
    expect(flags('curved', 'curved')).toMatch(/curved hem, which is your starting preference/i);
    expect(flags('straight', 'curved')).toMatch(/you lean toward curved hems/i);
    expect(flags('straight', 'straight')).toMatch(/straight hem, which is your starting preference/i);
    expect(flags('straight', 'unknown')).not.toMatch(/prefer|lean/i);
  });
});

test('an evening entry is dated with the local day', () => {
  expect(localDay(new Date('2026-03-02T01:30:00Z'), 'America/New_York')).toBe('2026-03-01');
  expect(localDay(new Date('2026-03-01T23:30:00Z'), 'Europe/Rome')).toBe('2026-03-02');
});
