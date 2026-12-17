import { expect, test } from 'vitest';
import { defaultSettings } from '@/engine/settings';
import { advice, closestOf, evaluateProduct } from '@/server/services/analysis';

const tee = (over = {}) => ({ title: 'Plain piece', brand: 'Nobody Knows', retailer: 'shopbop', fitText: '', condition: 'new', sizes: ['M'], resolved: {}, category: 'tshirt', stretch: 'low', cut: 'standard', hemType: 'straight', composition: '100% cotton', bodyRanges: [], ...over }) as unknown as Parameters<typeof evaluateProduct>[0];
const context = { settings: defaultSettings, references: [], body: null, labelBody: { chestCm: null, trouserWaistCm: 88.9, neckCm: null }, usualSize: 'M' } as unknown as Parameters<typeof evaluateProduct>[1];
const say = (p: ReturnType<typeof tee>, who = context): ReturnType<typeof advice> => advice(p, evaluateProduct(p, who), null);

const nobody = { settings: defaultSettings, references: [], body: null, labelBody: { chestCm: null, trouserWaistCm: null, neckCm: null }, usualSize: '' } as unknown as Parameters<typeof evaluateProduct>[1];

test('someone about whom nothing is known is told what to do next, in the words of this app', () => {
  expect(say(tee(), nobody)).toMatchObject({ headline: 'Set your trial ranges first.', verdict: 'insufficient' });
  expect(say(tee({ category: 'trousers' }), nobody).verdict).toBe('insufficient');
});
test('the size someone usually takes is enough for a first answer, which says what it rests on', () => {
  const said = say(tee());
  expect(said).toMatchObject({ verdict: 'try_first', headline: expect.stringMatching(/\bmedium\b/) });
  expect(said.sentence).toMatch(/should be about .* from what M usually means/);
});
test('a waist is enough for trousers, and the label is not taken for a measurement', () => {
  const pants = tee({ category: 'trousers', sizes: ['30', '34', '38'] });
  expect(say(pants).headline).toMatch(/34/);
  expect(closestOf(evaluateProduct(pants, context))).toBe('34');
});
test('an unusual cut or a very stretchy fabric gets an answer too, and never a strong match', () => {
  for (const over of [{ cut: 'unusual' }, { stretch: 'high' }]) expect(say(tee(over)).verdict).not.toBe('strong');
});
