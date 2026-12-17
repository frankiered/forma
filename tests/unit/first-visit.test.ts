import { expect, test } from 'vitest';
import { defaultSettings } from '@/engine/settings';
import { advice, closestOf, evaluateProduct } from '@/server/services/analysis';

const tee = (over = {}) => ({ sizes: ['M'], resolved: [], category: 'tshirt', stretch: 'low', cut: 'standard', hemType: 'straight', composition: '100% cotton', bodyRanges: [], ...over }) as unknown as Parameters<typeof evaluateProduct>[0];
const context = { settings: defaultSettings, references: [], body: null, labelBody: { chestCm: null, trouserWaistCm: 88.9, neckCm: null }, usualSize: 'M' } as unknown as Parameters<typeof evaluateProduct>[1];
const say = (p: ReturnType<typeof tee>): ReturnType<typeof advice> => advice(p, evaluateProduct(p, context), null);

test('someone new is told what to do next, in the words of this app', () => {
  expect(say(tee())).toMatchObject({ headline: 'Set your trial ranges first.', sentence: 'Forma has no widths and lengths to hold this against yet. Add them under Profile, Trial ranges.' });
});
test('a piece that is never scored does not ask for ranges', () => {
  const said = say(tee({ category: 'trousers' }));
  expect(said.headline).toBe('No size advice for this one.');
  expect(said.sentence).toBe('The fit is only worked out for tees. Compare its numbers with one you own.');
});
test('where a label is a measurement itself, it names the size to start with', () => {
  const pants = tee({ category: 'trousers', sizes: ['33', '34', '35', '36'] });
  expect(say(pants)).toMatchObject({ headline: 'Start with 35.', sentence: expect.stringMatching(/^Your trouser waist is 35 in/), verdict: 'insufficient' });
  expect(closestOf(evaluateProduct(pants, context))).toBe('35');
});
test('a tee whose cut cannot be scored says so, because someone is deciding whether to buy it', () => {
  expect(say(tee({ cut: 'unusual' }))).toMatchObject({ headline: 'This cut is not scored.', sentence: expect.stringContaining('needs its own calibration') });
  expect(say(tee({ stretch: 'high' }))).toMatchObject({ headline: 'This fabric is not scored.' });
});
