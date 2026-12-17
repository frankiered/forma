import { AxeBuilder } from '@axe-core/playwright';
import { expect, test as plain, type BrowserContext, type Page } from '@playwright/test';
import type { EndpointName, Output } from '../../src/contract/v1';

/** Every test also fails when a page breaks its own content policy, in any tab it opened. */
export const test = plain.extend<{ policy: void }>({
  policy: [async ({ context }, use) => {
    const broken: string[] = [];
    context.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) broken.push(`${m.page()?.url()}: ${m.text()}`); });
    await use();
    expect(broken).toEqual([]);
  }, { auto: true }],
});

let count = 0;
/** A new person each time, so no test sees what another one changed. `empty` gives an account with nothing in it, `untidy` one with pieces as messy as real ones. */
export const someone = (kind: 'full' | 'empty' | 'untidy' = 'full') => `${kind}-${Date.now()}-${(count += 1)}@example.com`;

export async function signIn(page: Page, email = someone()) {
  const r = await page.request.post('/api/v1/auth/verify', { data: { email, code: '123456', client: 'web' } });
  expect(r.ok()).toBe(true);
  return email;
}
/** Asks the stand-in directly, as another device would. */
export async function ask<N extends EndpointName>(page: Page, name: N, path = name.split(' ')[1]!, data?: unknown): Promise<Output<N>> {
  const r = await page.request.fetch(`/api/v1${path}`, { method: name.split(' ')[0], ...(data ? { data } : {}) });
  expect(r.ok(), `${name} answered ${r.status()}`).toBe(true);
  return (await r.json()) as Output<N>;
}
/** Cuts the connection. Playwright's switch does not reach what the service worker asks for, so that is cut as well. */
export async function goOffline(context: BrowserContext) {
  await context.setOffline(true);
  for (const worker of context.serviceWorkers()) await worker.evaluate(() => { Object.assign(globalThis, { before: globalThis.fetch, fetch: () => Promise.reject(new TypeError('Failed to fetch')) }); });
}
export async function comeBack(context: BrowserContext) {
  for (const worker of context.serviceWorkers()) await worker.evaluate(() => { globalThis.fetch = (globalThis as unknown as { before: typeof fetch }).before; });
  await context.setOffline(false);
}
/** Every rule of WCAG 2.2 A and AA that a machine can check. */
export async function checkAccess(page: Page) {
  // The axe package was built against another Playwright release. Only its types differ.
  const same = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'];
  const { violations } = await new AxeBuilder({ page: same }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).exclude('nextjs-portal').analyze();
  expect(violations.map((v) => `${v.id}: ${v.help} (${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')})`)).toEqual([]);
}
/** Nothing sticks out sideways. Names what does. */
export async function checkWidth(page: Page) {
  const wide = await page.evaluate(() => {
    if (document.documentElement.scrollWidth <= innerWidth) return [];
    const out = [...document.querySelectorAll('main *, header *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 && !e.closest('.scroll, .rail'));
    return [`${location.pathname} is ${document.documentElement.scrollWidth} wide in a window of ${innerWidth}`, ...out.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} ends at ${Math.round(e.getBoundingClientRect().right)}`)];
  });
  expect(wide).toEqual([]);
}
