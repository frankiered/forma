/**
 * Uses a running Forma the way a person does, in Chrome, on the real database: sign in, paste a link, read the verdict, save, open again.
 *
 *   npx tsx scripts/check-live-site.mts <secrets file> <site address> [phone|desk]
 *
 * One invented account with invented measurements. It is removed at the end. No mail is sent: the request for a code is answered here,
 * and the code comes from the admin service. Pictures go to test-results/live/.
 */
import { mkdirSync } from 'node:fs';
import { chromium, devices, type Page } from '@playwright/test';
import { account, check, codeFor, knownPage, origin, rest, withCleanUp } from './live/support';

const size = rest[0] ?? 'phone';
const link = knownPage();
const folder = 'test-results/live';
mkdirSync(folder, { recursive: true });
const { defaultBrowserType: _, ...phone } = devices['iPhone 14'];
const browser = await chromium.launch({ channel: 'chrome' });
let page: Page | undefined;
/** A picture of the screen, and a look for anything that sticks out sideways. */
const shot = async (name: string) => {
  await page!.screenshot({ path: `${folder}/${name}-${size}.png` });
  const wide = await page!.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= limit) return [];
    return [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > limit + 1 && !e.closest('.scroll')).slice(0, 6)
      .map((e) => `${e.tagName.toLowerCase()}.${e.className} "${(e.textContent ?? '').trim().slice(0, 40)}" ${Math.round(e.getBoundingClientRect().right)} of ${limit}`);
  });
  if (wide.length) check(`${name} fits the screen`, false, wide.join(' | '));
};
const visit = async (): Promise<void> => {
  const email = await account('site');
  const context = await browser.newContext(size === 'phone' ? phone : { viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
  const troubles: string[] = [];
  page.on('pageerror', (e) => troubles.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|favicon/.test(m.text())) troubles.push(`${m.text()} ${m.location().url}`); });
  page.on('response', async (r) => { if (r.url().startsWith(origin!) && r.status() >= 400) console.log(`      ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname} on ${new URL(page!.url()).pathname}: ${(await r.text().catch(() => '')).slice(0, 160)}`); });
  await page.route('**/api/v1/auth/code', (r) => r.fulfill({ json: { ok: true } }));

  await page.goto(`${origin}/`);
  await page.waitForURL(/sign-in/);
  check('someone who is signed out lands on sign in', true);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a code' }).click();
  const code = await codeFor(email);
  const field = page.getByLabel('Six digits from the email');
  await field.waitFor();
  await shot('1-code');
  await field.fill(code);
  // Some forms send themselves once the code is complete.
  await page.getByRole('button', { name: /sign in|continue/i }).click({ timeout: 3000 }).catch(() => undefined);
  const box = page.getByRole('textbox').or(page.getByRole('searchbox')).first();
  await page.waitForURL((u) => !u.pathname.includes('sign-in'), { timeout: 20_000 });
  check('the code signs in', true);
  await page.waitForLoadState('networkidle');
  await shot('2-empty');

  await box.fill(link);
  const started = performance.now();
  await page.getByRole('button', { name: 'Read it', exact: true }).click();
  await page.waitForURL(/reading|products|import/, { timeout: 15_000 });
  await shot('3-reading');
  await page.waitForURL(/\/products\//, { timeout: 60_000 });
  await page.getByRole('button', { name: /^save/i }).first().waitFor();
  console.log(`      from pasting the link to the product: ${((performance.now() - started) / 1000).toFixed(1)} s`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  await shot('4-product');
  check('the product opens with a verdict', (await page.getByRole('heading', { level: 1 }).innerText()).length > 5);
  const pictures = await page.locator('img').evaluateAll((all) => all.map((i) => ({ src: (i as HTMLImageElement).currentSrc, wide: (i as HTMLImageElement).naturalWidth })));
  check('the shop\'s pictures load', pictures.length > 0 && pictures[0]!.wide > 100, JSON.stringify(pictures.slice(0, 2)));

  await page.getByRole('button', { name: /^save/i }).first().click();
  // A size nobody chose is asked for, and never guessed.
  const which = page.getByRole('dialog').getByRole('button', { name: /^(M|Medium)\b/ }).first();
  if (await which.waitFor({ timeout: 3000 }).then(() => true, () => false)) await which.click();
  await page.waitForTimeout(1500);
  await page.goto(`${origin}/saved`, { waitUntil: 'networkidle' });
  await shot('5-saved');
  check('it is in Saved', (await page.getByRole('main').innerText()).toLowerCase().includes('crew'), await page.getByRole('main').innerText());

  await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
  await page.getByRole('textbox').or(page.getByRole('searchbox')).first().fill('black pants');
  const asked = performance.now();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.waitForURL(/\/search\//, { timeout: 20_000 });
  await page.locator('article.look').first().waitFor({ timeout: 20_000 });
  console.log(`      from asking for black pants to the first piece on the screen: ${((performance.now() - asked) / 1000).toFixed(1)} s`);
  check('a search for pants fills the page', (await page.locator('article.look').count()) >= 20, await page.locator('article.look').count());
  await page.waitForTimeout(2500);
  await shot('6-pants');
  const drawn = await page.locator('article.look img').evaluateAll((all) => all.slice(0, 4).map((i) => (i as HTMLImageElement).naturalWidth));
  check('with pictures', drawn.length > 0 && drawn.every((w) => w > 100), drawn);

  for (const [name, where] of [['7-wardrobe', '/wardrobe'], ['8-profile', '/profile']] as const) {
    await page.goto(origin + where, { waitUntil: 'networkidle' });
    await shot(name);
  }
  check('nothing went wrong in the page', troubles.length === 0, [...new Set(troubles)].join(' | '));
};
await withCleanUp(() => visit().catch(async (error: unknown) => {
  await shot('0-stopped-here').catch(() => undefined);
  throw error;
}).finally(() => browser.close()));
