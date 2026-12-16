import { spawnSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import { genericPage } from '../../fixtures/retailers';

const run = (input: unknown) => {
  const r = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/edge/parse-cli.ts'], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', maxBuffer: 2e7 });
  return { code: r.status, out: r.stdout ? (JSON.parse(r.stdout) as Record<string, unknown>) : null, err: r.stderr };
};
const url = 'https://tees.example.com/tee';

describe('the parser that the Python worker calls', { timeout: 30_000 }, () => {
  test('says what a browser has to do, and nothing for a shop without steps', () => {
    expect(run({ op: 'plan', url: 'https://www.zara.com/us/en/invented-p01234567.html?x=1' }).out).toMatchObject({ ok: true, steps: { ready: expect.any(String) } });
    expect(run({ op: 'plan', url }).out).toEqual({ ok: true, url, steps: null });
  });
  test('reads a page, whatever letters are in it', () => {
    const r = run({ op: 'parse', url, sharedUrl: null, sources: [{ url, text: genericPage('<h1>Tee</h1>', { name: 'Ünïque Tee “£”' }), kind: 'page' }] });
    expect(r.out).toMatchObject({ ok: true, result: { product: { title: 'Ünïque Tee “£”', retailer: 'generic' }, chosen: null } });
  });
  test('a page without a product, and an address that is not public', () => {
    expect(run({ op: 'parse', url, sources: [{ url, text: '<h1>About</h1>', kind: 'page' }] }).out).toMatchObject({ ok: false, code: 'not_a_product' });
    expect(run({ op: 'plan', url: 'http://localhost/x' }).out).toMatchObject({ ok: false, code: 'not_a_product' });
  });
  test.each([['not json'], [{ op: 'other', url }], [{ op: 'parse', url, sources: [] }], [{ op: 'plan', url, extra: 1 }]])('refuses a request it does not know', (input) => {
    const r = run(input);
    expect([r.code, r.out]).toEqual([1, null]);
    expect(r.err).not.toContain('not json');
  });
});
