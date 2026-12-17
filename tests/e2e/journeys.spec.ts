import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { SHOTS, STAND_IN, WEB } from '../../playwright.config';
import { ask, checkAccess, comeBack, goOffline, signIn, someone, test } from './help';
import { GOOD_ANSWER } from './stub/answer.mjs';

const PIMA = 'https://bottega-prova.example/pima-tee';
const first = async (page: Page) => (await ask(page, 'GET /products')).items[0]!;
const look = (page: Page, name: string | RegExp) => page.getByRole('article').filter({ hasText: name });
/** What the bookmark does when it is pressed on the page that is open. */
const pressBookmark = (shop: Page, code: string) => shop.evaluate((js) => { (0, eval)(js); }, decodeURIComponent(code.replace(/^javascript:/, '')));

test('sign in, read a link, save the piece and find it again', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(someone());
  await page.getByRole('button', { name: 'Email me a code' }).click();
  const digits = page.getByLabel('Six digits from the email');
  await expect(digits).toBeFocused();
  await expect(digits).toHaveAttribute('autocomplete', 'one-time-code');
  await digits.fill('999999');
  await expect(page.getByText('That code is wrong or too old.')).toBeVisible();
  // Pasted the way mail apps copy it, with a space in the middle.
  await digits.fill('123 456');
  await expect(page.getByRole('heading', { name: 'Paste a link, or say what you want' })).toBeVisible();

  await page.getByLabel('Paste a link, or say what you want').fill(`Look at this: ${PIMA}`);
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(page).toHaveURL(/\/reading\//);
  // Reloading in the middle loses nothing.
  await page.reload();
  await expect(page).toHaveURL(/\/products\//);
  const save = page.getByRole('button', { name: /^Saved?$/ });
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  const title = await page.locator('h1').innerText();

  await page.getByRole('link', { name: 'Saved', exact: true }).click();
  await expect(page).toHaveURL(/\/saved$/);
  await expect(look(page, title)).toBeVisible();
  await page.reload();
  await look(page, title).getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/saved$/);
});

test('a shared link waits while someone signs in, and is only read after a yes', async ({ page }) => {
  await page.goto(`/share?text=${encodeURIComponent(`A tee ${PIMA}`)}`);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  // The phone closed the page while the email was read, so the address of the page is lost.
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(someone());
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByLabel('Six digits from the email').fill('123456');
  await expect(page.getByRole('heading', { name: 'Read this page from bottega-prova.example?' })).toBeVisible();
  expect((await ask(page, 'GET /jobs')).items).toHaveLength(0);
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(page).toHaveURL(/\/products\//);
});

test('a shop that only opens for people leads to a page handed over by hand', async ({ page }, info) => {
  await signIn(page);
  const refused = 'https://officina-chiusa.example/boxy-tee';
  await page.goto('/');
  await page.getByLabel('Paste a link, or say what you want').fill(refused);
  await page.getByRole('button', { name: 'Read it' }).click();
  const title = info.project.name === 'phone' ? 'Open the page and share it to Forma' : 'Open the page and send it to Forma';
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Open it at/ })).toHaveAttribute('href', refused);
  // The page comes in from somewhere else, such as the iPhone's share sheet. This one moves on by itself.
  await ask(page, 'POST /imports/page', '/imports/page', { url: refused, html: `<html>${'a page '.repeat(20)}</html>`, via: 'share' });
  await expect(page).toHaveURL(/\/products\//);
});

test('the bookmark hands over the open page, and nothing is sent before a yes', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/help/sharing');
  const mark = page.getByRole('link', { name: 'Send to Forma' });
  await expect(mark).toHaveAttribute('href', /^javascript:/);
  const code = (await mark.getAttribute('href'))!;
  const shop = await context.newPage();
  await shop.goto(`${STAND_IN}/shop/boxy-tee`);
  const [forma] = await Promise.all([context.waitForEvent('page'), pressBookmark(shop, code)]);
  await expect(forma.getByRole('heading', { name: 'Use this page from 127.0.0.1?' })).toBeVisible();
  expect((await ask(page, 'GET /jobs')).items).toHaveLength(0);
  await forma.getByRole('button', { name: 'Use it' }).click();
  await expect(forma).toHaveURL(/\/products\//);
});

test('a page nobody asked for is ignored', async ({ page, context }) => {
  await signIn(page);
  const stranger = await context.newPage();
  await stranger.goto(`${STAND_IN}/shop/boxy-tee`);
  // It opens Forma, but claims to be another shop.
  const [forma] = await Promise.all([context.waitForEvent('page'), stranger.evaluate((web) => {
    const w = window.open(`${web}/import#from=${encodeURIComponent('https://zara.example')}&url=${encodeURIComponent('https://zara.example/tee')}`)!;
    setInterval(() => w.postMessage({ forma: 'page', nonce: 'guess', url: 'https://zara.example/tee', html: 'x'.repeat(100) }, '*'), 200);
  }, WEB)]);
  await expect(forma.getByRole('heading', { name: 'zara.example did not hand the page over' })).toBeVisible({ timeout: 30_000 });
  await expect(forma.getByRole('button', { name: 'Use it' })).toHaveCount(0);
});

test('search results stream in, can be narrowed, and lead to a piece', async ({ page }) => {
  await signIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Filters' }).click();
  await expect(page.getByRole('radio', { name: 'New and used' })).toBeChecked();
  await page.getByLabel('Paste a link, or say what you want').fill('navy cotton tee, straight hem');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/\/search\//);
  for (const name of ['Matches every filter', 'Might match', 'Links nobody could check', 'Look in the stores yourself']) await expect(page.getByRole('heading', { name })).toBeVisible();
  const { understood } = await ask(page, 'GET /search/:id', new URL(page.url()).pathname);
  expect(understood.condition).toBe('any');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Matches every filter' })).toBeVisible();
});

test('what was found can be sorted, filtered and looked through to the end', async ({ page }, info) => {
  await signIn(page);
  const { job } = await ask(page, 'POST /search', '/search', { text: 'every pair of trousers' });
  await page.goto(`/search/${job.id}`);
  const titles = () => page.locator('article.look h3').allInnerTexts();
  await expect(page.getByText(/^146 pieces\./)).toBeVisible();
  await page.getByLabel('Sort by').selectOption({ label: 'Lowest price' });
  await expect(page.getByRole('heading', { name: 'Lowest price first' })).toBeVisible();
  await expect(async () => expect((await titles()).slice(0, 3)).toEqual(['Trousers number 1', 'Trousers number 2', 'Trousers number 3'])).toPass();

  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Filter' });
  await sheet.getByRole('radio', { name: 'Used', exact: true }).check();
  await sheet.getByRole('checkbox', { name: /^Sartoria Finta/ }).check();
  await sheet.getByLabel('Up to').fill('60.00');
  await sheet.getByLabel('Up to').press('Enter');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${SHOTS}/results-filter-${info.project.name}.png`, animations: 'disabled' });
  await checkAccess(page);
  await sheet.getByRole('button', { name: /^Show \d+ pieces$/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Filter, 3 on' })).toBeFocused();
  for (const look of await page.locator('article.look').all()) await expect(look).toContainText('Used.');

  await page.screenshot({ path: `${SHOTS}/results-narrowed-${info.project.name}.png`, animations: 'disabled' });
  // The address holds all of it, so reloading, going back and sending the link to yourself give the same page.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Remove Up to $60' })).toBeVisible();
  await expect(page.getByLabel('Sort by')).toHaveValue('price_up');
  await page.getByRole('button', { name: 'Remove Up to $60' }).click();
  await expect(page.getByRole('button', { name: 'Filter, 2 on' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.getByText(/^146 pieces\./)).toBeVisible();

  await expect(page.locator('article.look')).toHaveCount(60);
  await page.getByRole('button', { name: 'Show 60 more' }).click();
  await expect(page.locator('article.look')).toHaveCount(120);
  await page.getByRole('button', { name: 'Show 26 more' }).click();
  await expect(page.locator('article.look')).toHaveCount(146);
  await expect(page.getByRole('button', { name: /^Show \d+ more/ })).toHaveCount(0);
});

test('filters that leave nothing say so, and can be taken away', async ({ page }) => {
  await signIn(page);
  const { job } = await ask(page, 'POST /search', '/search', { text: 'every pair of trousers' });
  await page.goto(`/search/${job.id}?min=900&sort=nonsense`);
  await expect(page.getByRole('heading', { name: 'Nothing is left with these filters' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear all filters' }).click();
  await expect(page.locator('article.look')).toHaveCount(60);
});

test('pieces found store by store never move what is already on the page', async ({ page }) => {
  await signIn(page);
  const { job } = await ask(page, 'POST /search', '/search', { text: 'navy tee for slow days' });
  await page.goto(`/search/${job.id}`);
  await expect(page.getByText(/Looked at \d+ of 12 stores/)).toBeVisible();
  const titles = () => page.locator('article.look h3').allInnerTexts();
  const seen: string[][] = [];
  await expect(async () => {
    seen.push(await titles());
    expect(await page.getByText(/Prices and stock are from/).count()).toBe(1);
  }).toPass({ intervals: [150] });
  const sections = page.locator('section', { has: page.locator('article.look') });
  expect(await sections.count()).toBe(2);
  for (let i = 1; i < seen.length; i++) {
    const [before, now] = [seen[i - 1]!, seen[i]!];
    expect(now.filter((t) => before.includes(t)), 'what was there keeps its order').toEqual(before);
  }
  expect((await titles()).slice(0, 3)).toEqual(['Heavy jersey crew tee', 'Washed pima tee', 'Pocket tee in slub cotton']);
  await page.getByRole('button', { name: 'Put the best matches first' }).click();
  expect((await titles()).slice(0, 3)).toEqual(['Heavy jersey crew tee', 'Pocket tee in slub cotton', 'Washed pima tee']);
  await expect(page.getByRole('button', { name: 'Put the best matches first' })).toHaveCount(0);
});

test('pants are found too, with the size that fits best, and nothing to wait for', async ({ page }) => {
  await signIn(page);
  await page.goto('/');
  await page.getByLabel('Paste a link, or say what you want').fill('pleated trousers in stone');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const look = (title: string) => page.locator('article.look', { has: page.getByRole('heading', { name: title }) });
  await expect(look('Cotton drill trousers')).toContainText('Size 48 likely fits. Estimated from a size chart.');
  await expect(look('Linen drawstring trousers')).toContainText('Size 50 may fit, but is sold out.');
  await expect(look('Wool flannel trousers')).toContainText('Medium is a long shot. Estimated from the label alone.');
  await expect(look('Corduroy trousers')).toContainText('In stock, sizes not listed.');
  await expect(look('Pleated evening trousers')).toContainText('Sold out.');
  await expect(page.getByText(/^6 pieces\. Prices and stock are from (today|yesterday|\w+ \d+).* or later\. No piece mentions pleated/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop searching' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Look in the stores yourself' })).toBeVisible();
});

test('two saved pieces side by side, the differences first', async ({ page }) => {
  await signIn(page);
  await page.goto('/saved');
  await page.getByRole('button', { name: 'Compare two' }).click();
  await page.getByRole('checkbox', { name: /Heavy jersey crew tee/ }).check();
  await page.getByRole('checkbox', { name: /Fine stretch jersey tee/ }).check();
  await page.getByRole('button', { name: 'Compare them' }).click();
  await expect(page).toHaveURL(/\/compare\?/);
  const rows = page.getByRole('table', { name: /Parts that differ/ }).getByRole('rowheader');
  await expect(rows.first()).toContainText('Front length');
  await page.getByLabel('Size').last().selectOption('L');
  await expect(page).toHaveURL(/sizeB=L/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/saved$/);
});

test('size, color and the owned piece stay in the address', async ({ page }) => {
  await signIn(page);
  await page.goto(`/products/${(await first(page)).id}`);
  await page.getByRole('radio', { name: /^L, large/ }).check();
  await expect(page).toHaveURL(/size=L/);
  await expect(page.locator('.verdict')).toContainText('Large.');
  await page.reload();
  await expect(page.getByRole('radio', { name: /^L, large/ })).toBeChecked();
});

test('a size nobody chose is asked for, and never saved by itself', async ({ page }) => {
  await signIn(page, someone('untidy'));
  const { version, ...mine } = await ask(page, 'GET /preferences');
  await ask(page, 'PATCH /preferences', '/preferences', { ...mine, usualSize: '', version });
  const { items } = await ask(page, 'GET /products');
  const kept = async () => (await ask(page, 'GET /saved')).items;
  const sweater = items.find((p) => p.category === 'knitwear')!;
  // The stand-in has nothing to hold a jacket against, so no size is picked for this person.
  await ask(page, 'PATCH /products/:id', `/products/${sweater.id}`, { category: 'jacket', version: sweater.version });
  for (const s of await kept()) if (s.product.id === sweater.id) await ask(page, 'DELETE /saved/:id', `/saved/${s.id}`);

  await page.goto(`/products/${sweater.id}`);
  await expect(page.getByRole('group', { name: 'Size' }).getByRole('radio', { checked: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const which = page.getByRole('dialog', { name: 'Which size?' });
  await expect(which).toBeVisible();
  expect((await kept()).some((s) => s.product.id === sweater.id)).toBe(false);
  await which.getByRole('button', { name: 'L, Large' }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await kept()).find((s) => s.product.id === sweater.id)?.size).toBe('L');

  await page.goto(`/products/${sweater.id}`);
  await page.getByRole('button', { name: /^Open at/ }).click();
  await which.getByRole('button', { name: 'Choose it at the shop' }).click();
  const shop = page.getByRole('dialog', { name: /^Open at/ });
  await expect(shop.getByText(/You order and pay there/)).toBeVisible();

  // The size that was just picked is the one the shop is asked for.
  await page.goto(`/products/${sweater.id}`);
  await page.getByRole('button', { name: /^Open at/ }).click();
  await which.getByRole('button', { name: 'L, Large' }).click();
  await expect(shop.getByText(/You order and pay there/)).toBeVisible();
  await expect(shop.getByText(/(^|, )large$/i)).toBeVisible();
});

test('with nine pictures and long names, Save stays in reach on a phone', async ({ page }) => {
  await signIn(page, someone('untidy'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/products/${(await first(page)).id}?size=L+Long`);
  const last = page.getByRole('button', { name: 'Picture 9 of 9' });
  await last.focus();
  await expect(last).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
});

test('the whole picture opens, moves with the arrow keys and closes with Escape', async ({ page }) => {
  await signIn(page);
  await page.goto(`/products/${(await first(page)).id}`);
  const opener = page.getByRole('button', { name: /Show the whole picture/ });
  await opener.focus();
  await page.keyboard.press('Enter');
  const viewer = page.getByRole('dialog', { name: /whole picture/ });
  await expect(viewer.getByText('1 of 3')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByText('2 of 3')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('corrections: settle two sources, type a number, paste a chart', async ({ page }) => {
  await signIn(page);
  const { id } = await first(page);
  await page.goto(`/products/${id}#sources`);
  const other = page.getByRole('radio', { name: /Brand-wide chart|Product page/ }).and(page.locator(':not(:checked)')).first();
  await other.check();
  await expect(page.getByText('You have settled this one.')).toBeVisible();

  await page.goto(`/products/${id}#numbers`);
  const chest = page.getByLabel('Chest, size M');
  await chest.fill('wide');
  await page.getByRole('button', { name: 'Save the numbers' }).click();
  await expect(page.getByText('“wide” is not a length.')).toBeVisible();
  await chest.fill('53');
  await page.getByRole('button', { name: 'Save the numbers' }).click();
  await expect(page.locator('#numbers').getByText('Saved. The advice above now uses them.')).toBeVisible();
  expect((await ask(page, 'GET /products/:id', `/products/${id}`)).measurements.find((m) => m.size === 'M' && m.field === 'chest' && m.inUse)?.cm).toBe(53);

  await page.goto(`/products/${id}#chart`);
  await page.getByLabel('Size chart').fill('Size\tS\tM\tL\nChest\t100\t104\t108');
  await page.getByRole('button', { name: 'Read the chart' }).click();
  await page.getByRole('button', { name: 'Centimeters' }).click();
  await page.getByRole('button', { name: 'All the way around the garment' }).click();
  await expect(page.getByText('What was read. Nothing is saved yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Use these numbers' }).click();
  await expect(page.locator('#chart').getByText('Saved. The advice above now uses them.')).toBeVisible();
});

test('opening at the store shows the choice first, then opens a plain new tab', async ({ page, context }) => {
  await signIn(page);
  const { id } = await first(page);
  await page.goto(`/products/${id}?size=M`);
  await page.getByRole('button', { name: 'Open at Bottega Prova' }).click();
  const sheet = page.getByRole('dialog', { name: 'Open at Bottega Prova' });
  await expect(sheet.getByText('medium')).toBeVisible();
  await expect(sheet.getByText(/You order and pay there, not here/)).toBeVisible();
  const link = sheet.getByRole('link', { name: 'Open Bottega Prova' });
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const [shop] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await expect(shop).toHaveURL(new RegExp(`^${STAND_IN}/shop/`));
  expect(await shop.evaluate(() => window.opener)).toBeNull();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open at Bottega Prova' })).toBeFocused();
});

test.describe('without a connection', () => {
  test.use({ serviceWorkers: 'allow' });
  test('a note waits on the device, the saved list can be read, and the note is sent later', async ({ page, context }, info) => {
    await signIn(page);
    await page.goto('/saved');
    await expect(look(page, 'Heavy jersey crew tee')).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect(look(page, 'Heavy jersey crew tee')).toBeVisible();
    await page.waitForLoadState('networkidle');

    await goOffline(context);
    await page.getByRole('button', { name: /note on Heavy jersey crew tee/ }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Written on the train');
    await page.getByRole('button', { name: 'Keep the note' }).click();
    await expect(page.getByText(/One change is waiting on this device/)).toBeVisible();
    await page.getByRole('button', { name: /^Take off Pocket tee in slub cotton/ }).click();
    await expect(look(page, 'Pocket tee in slub cotton')).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'No connection' })).toBeVisible();
    await expect(page.getByText(/^Last updated/)).toBeVisible();
    await expect(look(page, 'Heavy jersey crew tee')).toContainText('Written on the train');
    await checkAccess(page);
    await page.screenshot({ path: `${SHOTS}/offline-kept-${info.project.name}.png`, fullPage: true });

    // The page opens again by itself, and then sends what was waiting.
    await comeBack(context);
    await expect(page.getByRole('heading', { level: 1, name: 'Saved' })).toBeVisible();
    await expect(look(page, 'Heavy jersey crew tee')).toContainText('Written on the train');
    await expect.poll(async () => (await ask(page, 'GET /saved')).items.map((s) => s.note)).toContain('Written on the train');
    await expect.poll(async () => (await ask(page, 'GET /saved')).items.some((s) => s.product.title.startsWith('Pocket tee'))).toBe(false);
    await expect(page.getByText(/waiting/)).toHaveCount(0);
  });

  test('the device keeps no answers from the API, and signing out wipes the rest', async ({ page }) => {
    await signIn(page);
    await page.goto('/saved');
    await expect(look(page, 'Heavy jersey crew tee')).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect(look(page, 'Heavy jersey crew tee')).toBeVisible();
    const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname)))).flat());
    expect(cached).toContain('/offline');
    expect(cached.filter((path) => path !== '/offline' && !path.startsWith('/_next/static/') && !path.startsWith('/icons/') && path !== '/cover.webp')).toEqual([]);

    await page.goto('/profile/data');
    await page.getByRole('button', { name: 'Sign out here' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    const left = await page.evaluate(() => new Promise<number>((done) => {
      const r = indexedDB.open('forma', 1);
      r.onsuccess = () => { const all = r.result.transaction('kept').objectStore('kept').count(); all.onsuccess = () => done(all.result); };
    }));
    expect(left).toBe(0);
  });
});

test('two versions of a note are both shown, and a person decides', async ({ page }) => {
  await signIn(page);
  await page.goto('/saved');
  await page.getByRole('button', { name: /note on Heavy jersey crew tee/ }).click();
  const { items } = await ask(page, 'GET /saved');
  const item = items.find((s) => s.product.title === 'Heavy jersey crew tee')!;
  await page.request.post(`/api/v1/test/note/${item.id}`, { data: { note: 'From the phone' } });
  await page.getByRole('dialog').getByRole('textbox').fill('From the desk');
  await page.getByRole('button', { name: 'Keep the note' }).click();
  const clash = page.getByRole('alert', { name: 'Two versions' });
  await expect(clash).toContainText('From the phone');
  await expect(clash).toContainText('From the desk');
  await checkAccess(page);
  await clash.getByRole('button', { name: 'Keep yours' }).click();
  await expect(clash).toHaveCount(0);
  await expect.poll(async () => (await ask(page, 'GET /saved')).items.find((s) => s.id === item.id)!.note).toBe('From the desk');
});

test('a chat answer is checked first, and a malformed one adds no facts', async ({ page }) => {
  await signIn(page);
  await page.goto('/profile/assistants');
  await expect(page.getByText('Automatic access is off').first()).toBeVisible();
  await expect(page.getByText(/connected/i)).toHaveCount(0);
  await page.getByRole('link', { name: 'Write a request for Claude' }).click();
  await page.getByRole('checkbox', { name: /Heavy jersey crew tee/ }).check();
  await page.getByRole('button', { name: 'Write the request' }).click();
  const request = page.getByLabel('The request');
  await expect(request).toHaveValue(/Heavy jersey crew tee/);
  await expect(page.getByText('Your body measurements')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Claude' })).toHaveAttribute('href', 'https://claude.ai/new');
  // Coming back from the chat, even after the browser dropped the page.
  await page.reload();
  await expect(request).toHaveValue(/Heavy jersey crew tee/);

  const answer = page.getByLabel('What Claude answered');
  await answer.fill('{"format":"forma-research","claims":[{"field":');
  await page.getByRole('button', { name: 'Check the answer' }).click();
  await expect(page.getByRole('heading', { name: 'This is not the form that was asked for' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /as a note/ })).not.toBeChecked();

  await answer.fill(GOOD_ANSWER);
  await page.getByRole('button', { name: 'Check the answer' }).click();
  await expect(page.getByRole('heading', { name: 'What was found' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Stretch/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Midsection/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Chest/ })).toBeDisabled();
  await checkAccess(page);
  await page.getByRole('button', { name: 'Add this one' }).click();
  await expect(page.getByText('One item was added.')).toBeVisible();
});

test('a photo leaves its place and camera behind before it is sent', async ({ page }) => {
  // Playwright does not show files inside a form, so the page keeps a copy of what it sends.
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = async (to, how) => {
      const file = how?.body instanceof FormData ? how.body.get('file') : null;
      if (file instanceof File) Object.assign(window, { sent: { type: file.type, bytes: new TextDecoder('latin1').decode(await file.arrayBuffer()) } });
      return send(to, how);
    };
  });
  await signIn(page);
  const { items } = await ask(page, 'GET /garments');
  await page.goto(`/wardrobe/${items[2]!.id}#photos`);
  // A large picture with a fake camera note in front of it.
  const jpeg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [3000, 2000];
    c.getContext('2d')!.fillRect(0, 0, 3000, 1000);
    const bytes = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg'))).arrayBuffer());
    const note = new TextEncoder().encode('Exif\0\0SECRET-PLACE');
    return [...bytes.slice(0, 2), 0xff, 0xe1, 0, note.length + 2, ...note, ...bytes.slice(2)];
  });
  await page.getByLabel('Picture').setInputFiles({ name: 'tee.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) });
  await expect(page.getByAltText('The picture you chose')).toBeVisible();
  await page.getByRole('button', { name: 'Add the photo' }).click();
  await expect(page.getByText('Added.')).toBeVisible();
  const sent = await page.evaluate(() => (window as unknown as { sent: { type: string; bytes: string } }).sent);
  const size = await page.evaluate(async (bytes) => {
    const picture = await createImageBitmap(new Blob([Uint8Array.from(bytes, (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
    return [picture.width, picture.height];
  }, Buffer.from(sent.bytes, 'latin1').toString('latin1')).catch(() => null);
  expect(sent.type).toBe('image/jpeg');
  expect(sent.bytes).not.toContain('SECRET-PLACE');
  expect(size).toEqual([1800, 1200]);
});

test('what happened to an order is noted, and a kept piece joins the wardrobe', async ({ page }) => {
  await signIn(page);
  const { id } = await first(page);
  await page.goto(`/profile/log?product=${id}&size=M#add`);
  await expect(page.getByRole('combobox', { name: 'Size' })).toHaveValue('M');
  await page.getByRole('combobox', { name: 'Chest' }).selectOption('-1');
  await page.getByRole('button', { name: 'Note it' }).click();
  await expect(page.getByText(/^Noted/)).toBeVisible();
  const { items } = await ask(page, 'GET /outcomes');
  expect(items[0]).toMatchObject({ productId: id, size: 'M', decision: 'kept', ratings: { chest: -1 } });
  await page.getByRole('button', { name: 'Add it to the wardrobe' }).first().click();
  await expect(page.getByRole('link', { name: 'In your wardrobe' })).toBeVisible();
});

test('a suggested range is taken, then undone', async ({ page }) => {
  await signIn(page);
  await page.goto('/profile/ranges');
  await page.getByRole('button', { name: 'Change the range' }).click();
  await expect(page.getByText('Changed. Every piece is judged by the new range.')).toBeVisible();
  expect((await ask(page, 'GET /fit')).current.settings.bands.low?.frontLength.max).toBe(66.5);
  await page.getByRole('heading', { name: 'Earlier versions' }).click();
  await page.getByRole('button', { name: 'Undo the last change' }).click();
  await page.getByRole('button', { name: 'Go back one step' }).click();
  await expect(page.getByText('Went back one step.').first()).toBeVisible();
  expect((await ask(page, 'GET /fit')).current.settings.bands.low?.frontLength.max).toBe(66);
});

test('someone new sets ranges once, and then pieces are judged', async ({ page }) => {
  await signIn(page, someone('empty'));
  const { id } = await ask(page, 'POST /products', '/products', { title: 'Plain crew tee', category: 'tshirt' });
  await page.goto(`/products/${id}`);
  await page.getByRole('link', { name: 'Set your trial ranges' }).click();
  await expect(page.getByRole('heading', { name: 'You have no ranges yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Save your ranges' }).click();
  await expect(page.getByText('Fill in the widths and lengths for one kind of cloth first.')).toBeVisible();
  const boxes = page.getByRole('textbox', { name: /barely stretches/ });
  await expect(boxes).toHaveCount(16);
  for (let i = 0; i < 16; i++) await boxes.nth(i).fill(i % 2 ? '52' : '49.5');
  await page.getByRole('button', { name: 'Save your ranges' }).click();
  await expect(page.getByText('Saved. Every tee is now judged by these.')).toBeVisible();
  const { settings } = (await ask(page, 'GET /fit')).current;
  expect([settings.bands.low?.chest, settings.bands.medium, settings.weights.chest]).toEqual([{ min: 49.5, max: 52 }, null, 17]);
  await page.goto(`/products/${id}`);
  await expect(page.locator('.verdict')).not.toContainText('Set your trial ranges');
});

test('take everything out, try putting it back, and nothing changes before a yes', async ({ page }) => {
  await signIn(page);
  await page.goto('/profile/data');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the file' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^forma-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await file.path();
  expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({ format: 'forma-export', version: 1 });
  await page.getByLabel('File').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{oops') });
  await page.getByRole('button', { name: 'See what it would change' }).click();
  await expect(page.getByText('That file cannot be read.')).toBeVisible();
  await page.getByLabel('File').setInputFiles(path);
  await page.getByRole('button', { name: 'See what it would change' }).click();
  await expect(page.getByText('Nothing has changed yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Add them' }).click();
  await expect(page.getByText('Restored.')).toBeVisible();
});

test('deleting the account takes typed words, then removes everything', async ({ page }) => {
  const email = await signIn(page);
  const { id: before } = await ask(page, 'GET /me');
  await page.goto('/profile/data');
  const button = page.getByRole('button', { name: 'Delete my account' });
  await expect(button).toBeDisabled();
  await page.getByLabel(/^Type “delete everything”/).fill('delete everything');
  await button.click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
  // The same address now leads to another account, so the old one is gone.
  await signIn(page, email);
  expect((await ask(page, 'GET /me')).id).not.toBe(before);
});
