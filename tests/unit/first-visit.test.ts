import { expect, test } from 'vitest';
import { defaultSettings } from '@/engine/settings';
import { advice, evaluateProduct } from '@/server/services/analysis';

const tee = (over = {}) => ({ sizes: ['M'], resolved: [], category: 'tshirt', stretch: 'low', cut: 'standard', hemType: 'straight', composition: '100% cotton', ...over }) as unknown as Parameters<typeof evaluateProduct>[0];
const context = { settings: defaultSettings, references: [], body: null, usualSize: 'M' } as unknown as Parameters<typeof evaluateProduct>[1];
const say = (p: ReturnType<typeof tee>): ReturnType<typeof advice> => advice(p, evaluateProduct(p, context), null);

test('someone new is told what to do next, in the words of this app', () => {
  expect(say(tee())).toMatchObject({ headline: 'Set your trial ranges first.', sentence: 'Forma has no widths and lengths to hold this against yet. Add them under Profile, Trial ranges.' });
});
test('a piece that is never scored does not ask for ranges', () => {
  const said = say(tee({ category: 'trousers' }));
  expect(said.headline).toBe('Kept for reference.');
  expect(said.sentence).not.toMatch(/ranges/);
});
test('a tee whose cut cannot be scored says so, because someone is deciding whether to buy it', () => {
  expect(say(tee({ cut: 'unusual' }))).toMatchObject({ headline: 'This cut is not scored.', sentence: expect.stringContaining('needs its own calibration') });
  expect(say(tee({ stretch: 'high' }))).toMatchObject({ headline: 'This fabric is not scored.' });
});
