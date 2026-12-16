// Puts images side by side on one sheet, to look at many at once. Run: node tests/e2e/pictures/sheet.mjs out.png columns width file ...
import { readFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { chromium } from '@playwright/test';

const [out, columns, width, ...files] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: Number(columns) * (Number(width) + 12) + 12, height: 600 } });
  const type = (f) => (f.endsWith('.webp') ? 'webp' : 'png');
  await page.setContent(`<body style="margin:12px;display:flex;flex-wrap:wrap;gap:12px;background:#777;font:11px sans-serif;color:#fff;align-items:flex-start">${files
    .map((f) => `<div style="width:${width}px"><img style="width:100%;display:block" src="data:image/${type(f)};base64,${readFileSync(resolve(f)).toString('base64')}">${basename(f)}</div>`).join('')}`);
  await page.screenshot({ path: out, fullPage: true });
} finally {
  await browser.close();
}
