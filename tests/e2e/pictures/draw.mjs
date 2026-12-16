// Draws the invented product pictures. Run: node tests/e2e/pictures/draw.mjs [name ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const here = new URL('.', import.meta.url);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: `(() => {${readFileSync(new URL('cloth.js', here), 'utf8')}\n})()` });
  const all = await page.evaluate(() => globalThis.pictureNames);
  const wanted = process.argv.slice(2);
  for (const name of wanted.length ? wanted : all) {
    const data = await page.evaluate((n) => globalThis.drawOne(n), name);
    const bytes = Buffer.from(data, 'base64');
    writeFileSync(new URL(`${name}.webp`, here), bytes);
    console.log(name, `${Math.round(bytes.length / 1024)} KB`);
  }
} finally {
  await browser.close();
}
