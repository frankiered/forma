import { expect, type Page } from '@playwright/test';
import { BUILT, SHOTS } from '../../playwright.config';
import { ask, checkAccess, checkWidth, signIn, someone, test } from './help';

interface Screen { name: string; path: string | ((page: Page) => Promise<string>); shows: string | RegExp; before?: (page: Page) => Promise<void>; who?: 'empty' | 'nobody' }
const product = (i: number, rest = '') => async (page: Page) => `/products/${(await ask(page, 'GET /products')).items[i]!.id}${rest}`;
const garment = async (page: Page) => `/wardrobe/${(await ask(page, 'GET /garments')).items[0]!.id}`;
const reading = (url: string) => async (page: Page) => `/reading/${(await ask(page, 'POST /imports', '/imports', { url, via: 'paste' })).id}`;
const search = (text: string) => async (page: Page) => `/search/${(await ask(page, 'POST /search', '/search', { text })).job.id}`;
const compare = async (page: Page) => {
  const [a, , b] = (await ask(page, 'GET /saved')).items;
  return `/compare?${new URLSearchParams({ a: a!.product.id, sizeA: a!.size, b: b!.product.id, sizeB: b!.size })}`;
};
const unfold = async (page: Page) => {
  for (const fold of await page.locator('.fold > summary').all()) await fold.click();
};

const SCREENS: Screen[] = [
  { name: 'sign-in', path: '/sign-in', shows: 'Email me a code', who: 'nobody' },
  { name: 'search', path: '/', shows: 'Paste a link, or say what you want' },
  { name: 'search-filters', path: '/', shows: /All of them, unless/, before: (page) => page.getByRole('button', { name: 'Filters' }).click() },
  { name: 'search-empty', path: '/', shows: 'Paste a link, or say what you want', who: 'empty' },
  { name: 'results', path: search('navy cotton tee, straight hem, under $80'), shows: 'Links nobody could check' },
  { name: 'results-none', path: search('nothing like this'), shows: 'Nothing matched' },
  { name: 'results-other-kind', path: search('pleated trousers in stone'), shows: /Size 48 likely fits/ },
  { name: 'reading', path: reading('https://bottega-prova.example/slow-tee'), shows: 'Stop reading' },
  { name: 'hand-over', path: reading('https://officina-chiusa.example/boxy-tee'), shows: /Open the page and (share|send) it to Forma/ },
  { name: 'reading-refused', path: reading('https://bottega-prova.example/robots-tee'), shows: 'Send it yourself' },
  { name: 'product', path: product(0), shows: /Take the medium/ },
  { name: 'product-unfolded', path: product(0), shows: 'Where two sources disagree', before: unfold },
  { name: 'product-unknown', path: product(4), shows: /Nobody has measured/ },
  { name: 'product-other-kind', path: product(5), shows: /Against what should fit you/ },
  { name: 'product-first', path: async (page) => `/products/${(await ask(page, 'POST /products', '/products', { title: 'Plain crew tee', category: 'tshirt' })).id}`, shows: 'Set your trial ranges', who: 'empty' },
  { name: 'product-gone', path: '/products/00000000-0000-4000-8000-000000000000', shows: 'This is not here any more' },
  { name: 'checkout', path: product(2), shows: /You order and pay there/, before: (page) => page.getByRole('button', { name: /^Open at/ }).click() },
  { name: 'new-product', path: '/products/new', shows: 'Type in a piece' },
  { name: 'saved', path: '/saved', shows: /Heavy jersey crew tee/ },
  { name: 'saved-compare', path: '/saved', shows: 'Pick one more', before: async (page) => { await page.getByRole('button', { name: 'Compare two' }).click(); await page.getByRole('checkbox').first().check(); } },
  { name: 'saved-empty', path: '/saved', shows: 'Nothing saved yet', who: 'empty' },
  { name: 'compare', path: compare, shows: /closer to what you wear/ },
  { name: 'compare-empty', path: '/compare', shows: 'Pick two pieces first' },
  { name: 'wardrobe', path: '/wardrobe', shows: 'Beta Stretch Tee' },
  { name: 'wardrobe-empty', path: '/wardrobe', shows: 'Start with one tee that fits', who: 'empty' },
  { name: 'wardrobe-new', path: '/wardrobe/new', shows: 'Add it to the wardrobe' },
  { name: 'piece', path: garment, shows: /chest is slightly tight/ },
  { name: 'piece-unfolded', path: garment, shows: 'Note this day', before: unfold },
  { name: 'profile', path: '/profile', shows: 'Signed in as' },
  { name: 'body', path: '/profile/body', shows: 'Full chest' },
  { name: 'body-empty', path: '/profile/body', shows: 'Not measured yet', who: 'empty' },
  { name: 'preferences', path: '/profile/preferences', shows: 'Save preferences' },
  { name: 'ranges', path: '/profile/ranges', shows: 'Change the range' },
  { name: 'ranges-unfolded', path: '/profile/ranges', shows: 'Save as a new version', before: unfold },
  { name: 'ranges-empty', path: '/profile/ranges', shows: 'You have no ranges yet', who: 'empty' },
  { name: 'log', path: '/profile/log', shows: /the advice was right about/ },
  { name: 'log-empty', path: '/profile/log#add', shows: 'Nothing noted yet', who: 'empty' },
  { name: 'stores', path: '/profile/stores', shows: /each of the \d+ shops/ },
  { name: 'assistants', path: '/profile/assistants', shows: 'Open chat and paste' },
  { name: 'assistants-ask', path: '/profile/assistants/ask', shows: 'Pick the pieces' },
  { name: 'data', path: '/profile/data', shows: 'Delete my account' },
  { name: 'share', path: '/share?url=https%3A%2F%2Fbottega-prova.example%2Fpima-tee', shows: 'Read this page from bottega-prova.example?' },
  { name: 'share-nothing', path: '/share', shows: 'No link arrived' },
  { name: 'import', path: '/import', shows: 'Nothing arrived yet' },
  { name: 'help-sharing', path: '/help/sharing', shows: 'What it sends' },
  { name: 'help-home-screen', path: '/help/home-screen', shows: 'On iPhone and iPad' },
  { name: 'offline', path: '/offline', shows: 'You are online' },
  { name: 'not-found', path: '/nowhere', shows: 'There is no such page' },
];

for (const s of SCREENS) {
  test(`the ${s.name} screen can be seen and used by everyone`, async ({ page }, info) => {
    if (s.who !== 'nobody') await signIn(page, someone(s.who ?? 'full'));
    await page.goto(typeof s.path === 'string' ? s.path : await s.path(page));
    if (s.before) {
      await page.waitForLoadState('networkidle');
      await s.before(page);
    }
    await expect(page.getByText(s.shows).first()).toBeVisible();
    // The tools of the development server are not part of the page.
    if (!BUILT) await page.addStyleTag({ content: 'nextjs-portal { display: none }' });
    // Lazy pictures only load once they have been near the window.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
      scrollTo(0, 0);
    });
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${SHOTS}/${s.name}-${info.project.name}.png`, fullPage: true, animations: 'disabled' });
    await checkWidth(page);
    await checkAccess(page);
  });
}

test('the main navigation stays in reach on every page of a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Computers have it at the top');
  await signIn(page);
  for (const path of ['/', '/saved', '/wardrobe', '/profile', await product(0)(page)]) {
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const y of [0, 900, 400, 0]) {
      await page.evaluate((to) => scrollTo(0, to), y);
      await expect(nav.getByRole('link', { name: 'Wardrobe' })).toBeInViewport();
    }
  }
});

/** 640 is a computer at 200 percent zoom. */
const WIDTHS = [1280, 768, 640, 390, 320];
for (const s of SCREENS) {
  test(`the ${s.name} screen fits every width, whatever the shops publish`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One computer is enough, because this test sets its own sizes');
    if (s.who !== 'nobody') await signIn(page, someone(s.who ?? 'untidy'));
    await page.goto(typeof s.path === 'string' ? s.path : await s.path(page));
    await page.waitForLoadState('networkidle');
    await s.before?.(page);
    await expect(page.locator('main .waiting')).toHaveCount(0);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await checkWidth(page);
      if (['product', 'saved', 'results', 'piece'].includes(s.name) && [1280, 390].includes(width)) await page.screenshot({ path: `${SHOTS}/untidy-${s.name}-${width}.png`, fullPage: true });
    }
  });
}

test('nothing moves for people who ask for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto(await product(2)(page));
  await page.getByRole('button', { name: /^Open at/ }).click();
  const moving = await page.getByRole('dialog').evaluate((d) => getComputedStyle(d).animationDuration);
  expect(parseFloat(moving)).toBeLessThan(0.001);
});
