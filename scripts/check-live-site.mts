/**
 * Uses a running Forma the way a person does, in Chrome, on the real database: sign in, paste a link, read the verdict, save, open again.
 *
 *   npx tsx scripts/check-live-site.mts <secrets file> <site address> [phone|desk]
 *
 * One invented account with invented measurements. It is removed at the end. No mail is sent: the request for a code is answered here,
 * and the code comes from the admin service. Pictures go to test-results/live/.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, devices, type Page } from '@playwright/test';

const [path, origin, size = 'phone'] = process.argv.slice(2);
if (!path || !origin) throw new Error('Name the secrets file and the site address.');
const s = JSON.parse(readFileSync(path, 'utf8')) as { url: string; keys: { service_role: string } };
const link = (JSON.parse(readFileSync('src/retailers/cloud-reads.json', 'utf8')) as { store: string; url: string; code: string }[]).find((r) => r.store === 'everlane' && r.code === 'ok')!.url;
const admin = async (method: string, where: string, body?: object) => {
  const r = await fetch(`${s.url}/auth/v1/admin${where}`, { method, headers: { apikey: s.keys.service_role, authorization: `Bearer ${s.keys.service_role}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`The admin service answered ${r.status}`);
  return (await r.json().catch(() => ({}))) as { id?: string; email_otp?: string };
};
const folder = 'test-results/live';
mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (what: string, ok: boolean, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok || !detail ? '' : `  (${detail.slice(0, 900)})`}`);
};

const email = `forma-check-site-${randomUUID().slice(0, 8)}@example.com`;
const { id } = await admin('POST', '/users', { email, email_confirm: true });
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
try {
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
  const { email_otp: code } = await admin('POST', '/generate_link', { type: 'magiclink', email });
  const field = page.getByLabel('Six digits from the email');
  await field.waitFor();
  await shot('1-code');
  await field.fill(code!);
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
  await page.waitForTimeout(1500);
  await page.goto(`${origin}/saved`, { waitUntil: 'networkidle' });
  await shot('5-saved');
  check('it is in Saved', (await page.getByRole('main').innerText()).toLowerCase().includes('crew'), await page.getByRole('main').innerText());
  for (const [name, where] of [['6-wardrobe', '/wardrobe'], ['7-profile', '/profile']] as const) {
    await page.goto(origin + where, { waitUntil: 'networkidle' });
    await shot(name);
  }
  check('nothing went wrong in the page', troubles.length === 0, [...new Set(troubles)].join(' | '));
} catch (error) {
  check('the visit ran to its end', false, error instanceof Error ? error.message : String(error));
  await shot('0-stopped-here').catch(() => undefined);
} finally {
  await browser.close();
  await admin('DELETE', `/users/${id}`).catch((e: Error) => check('the invented account was removed', false, e.message));
}
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
