// Takes pictures of screens while designing. Needs the stand-in on 4610 and `next dev` on 3210.
// Run: node tests/e2e/look.mjs [--phone|--desk] [--who=email] name=/path ...
import { mkdirSync } from 'node:fs';
import { chromium, devices } from '@playwright/test';

const args = process.argv.slice(2);
const base = process.env.LOOK_BASE ?? 'http://127.0.0.1:3210';
const who = args.find((a) => a.startsWith('--who='))?.slice(6) ?? 'look@example.com';
const full = !args.includes('--fold');
const sizes = { desk: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } };
const wanted = args.includes('--phone') ? ['phone'] : args.includes('--desk') ? ['desk'] : ['desk', 'phone'];
mkdirSync('test-results/look', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const size of wanted) {
    const context = await browser.newContext({ viewport: sizes[size], deviceScaleFactor: 1, hasTouch: size === 'phone', ...(size === 'phone' ? { userAgent: devices['iPhone 14'].userAgent } : {}), serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/WebSocket|Service Worker|404/.test(m.text())) console.log(`  ${size} ${m.type()}: ${m.text().slice(0, 300)}`); });
    page.on('pageerror', (e) => console.log(`  ${size} page error: ${e.message.slice(0, 300)}`));
    if (who !== 'nobody') await context.request.post(`${base}/api/v1/auth/verify`, { data: { email: who, code: '123456', client: 'web' } });
    for (const arg of args.filter((a) => !a.startsWith('--'))) {
      const [name, ...rest] = arg.split('=');
      let path = rest.join('=');
      for (const [, list, n] of path.matchAll(/\{(\w+):(\d+)\}/g)) {
        const { items } = await (await context.request.get(`${base}/api/v1/${list}`)).json();
        path = path.replace(`{${list}:${n}}`, items[Number(n)].id);
      }
      await page.goto(base + path, { waitUntil: 'networkidle' });
      await page.addStyleTag({ content: 'nextjs-portal { display: none }' });
      // Lazy pictures only load once they have been near the window.
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `test-results/look/${name}-${size}.png`, fullPage: full });
    }
    await context.close();
  }
} finally {
  await browser.close();
}
