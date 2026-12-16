// Draws the app icons from public/icons/f.svg. Run: node tests/e2e/pictures/icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const folder = new URL('../../../public/icons/', import.meta.url);
const svg = readFileSync(new URL('f.svg', folder), 'utf8');
// A mask may cut off a fifth of the picture, so there the letter sits further in.
const inner = svg.replace('<path fill="#f7f2e8"', '<path transform="translate(256 256) scale(.8) translate(-261 -256)" fill="#f7f2e8"');
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [name, size, art] of [['f-180', 180, svg], ['f-192', 192, svg], ['f-512', 512, svg], ['f-maskable-512', 512, inner]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
    writeFileSync(new URL(`${name}.png`, folder), await page.screenshot());
    await page.close();
  }
} finally {
  await browser.close();
}
