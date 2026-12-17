import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { storeFor } from '@/retailers';
import type { BrowserSteps, PageSource, SectionSeen, WindowLists } from '@/retailers/contract';
import { looksLikeBotCheck } from '@/server/net/check';
import { robotsAllow } from '@/server/net/robots';

/** The shop wants a person, or wants to be left alone. Nothing here tries another way in. */
export class Refused extends Error {
  constructor(message: string, readonly retryAfterSeconds: number | null = null) { super(message); }
}
export interface ShopWindow {
  /** Opens one section, scrolls to its end and returns what the page itself loaded. */
  section(url: string, lists: Pick<WindowLists, 'holds' | 'inPage'>): Promise<SectionSeen>;
  /** Opens one product and its size guide. */
  product(url: string, steps: BrowserSteps): Promise<PageSource[]>;
  close(): Promise<void>;
}
export interface WindowOptions {
  /** The folder of the window's own profile. It is never the one that a person uses, so it holds no passwords and no accounts. */
  profile: string;
  /** Somebody sits at this computer and can answer when a shop asks for a person. */
  attended: boolean;
  say(text: string): void;
  /** For the tests, which have pages of their own. */
  channel?: string; headless?: boolean; scrollMs?: number; settleMs?: number; waitMs?: number; mayOpen?(url: URL): boolean;
}
const ANSWER_MINUTES = 3;
/** Where the check for robots that these stores use reports back. Chrome can pass it without anybody noticing, and then no person has answered it. */
const SILENT_CHECK = /^\/_sec\/|\/interstitial\//;
const [MOST_ANSWERS, MOST_ANSWER_CHARS, MOST_SCROLLS, MOST_SIZES] = [60, 15_000_000, 80, 14];

/**
 * An ordinary Chrome window that anyone at the computer can see, with nothing hidden about who drives it. It goes to pages that a person would open and
 * scrolls. Its only clicks are on a size guide. It never signs in, never answers a check, never agrees to cookies, and never touches a bag or a checkout.
 */
export async function openWindow(o: WindowOptions): Promise<ShopWindow> {
  const context: BrowserContext = await chromium.launchPersistentContext(o.profile, { ...(o.channel === '' ? {} : { channel: o.channel ?? 'chrome' }), headless: o.headless ?? false, viewport: { width: 1280, height: 860 }, acceptDownloads: false });
  const page: Page = context.pages()[0] ?? (await context.newPage());
  context.on('page', (other) => { if (other !== page) void other.close().catch(() => undefined); });
  page.setDefaultTimeout(8000);
  const mayOpen = o.mayOpen ?? ((url: URL) => url.protocol === 'https:' && !!storeFor(url)?.retrieval.includes('browser'));
  const rules = new Map<string, string>();
  let checked = false;
  page.on('request', (r) => { if (URL.canParse(r.url()) && SILENT_CHECK.test(new URL(r.url()).pathname)) checked = true; });
  const settle = () => page.waitForTimeout(o.settleMs ?? 5000);
  const nameOf = (url: string) => storeFor(new URL(url))?.name ?? 'The shop';

  async function visit(url: string): Promise<void> {
    checked = false;
    const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    const status = r?.status() ?? 0;
    if (status === 429) throw new Refused(`${nameOf(url)} asked to be left alone for a while.`, Number(r?.headers()['retry-after']) || null);
    if (status === 401 || status === 403 || status === 451) throw new Refused(`${nameOf(url)} did not let the window in.`);
    if (status === 404 || status === 410) throw new Error('That page is gone.');
    if (status >= 400) throw new Error('The shop had a problem of its own.');
  }
  async function open(url: string): Promise<void> {
    const address = new URL(url);
    if (!mayOpen(address)) throw new Refused('This shop is not read in a window.');
    if (!rules.has(address.host)) {
      // Asked by the same window, so that the shop sees one visitor and not two.
      const r = await page.goto(`${address.origin}/robots.txt`, { timeout: 30_000 }).catch(() => null);
      rules.set(address.host, r?.ok() ? await r.text().catch(() => '') : '');
    }
    if (!robotsAllow(rules.get(address.host)!, address.pathname + address.search)) throw new Refused(`${nameOf(url)} asks tools not to read this page.`);
    await visit(url);
    await settle();
    await person(url);
    if (!mayOpen(new URL(page.url()))) throw new Error('The shop sent the window somewhere else.');
  }
  /** A check is for a person. It is answered by one, in the window, or not at all. */
  async function person(url: string): Promise<void> {
    if (checked) throw new Refused(`${nameOf(url)} checked for robots, and no person answered.`);
    const asks = async () => looksLikeBotCheck(await page.content().catch(() => ''));
    if (!(await asks())) return;
    if (o.attended) {
      o.say(`${nameOf(url)} asks whether a person is there. Answer it in the Chrome window, and the reading goes on.`);
      for (const until = Date.now() + ANSWER_MINUTES * 60_000; Date.now() < until;) {
        await page.waitForTimeout(2000);
        if (!(await asks())) { await settle(); return; }
      }
    }
    throw new Refused(`${nameOf(url)} asked whether a person is there.`);
  }

  return {
    async section(url, lists) {
      const reading: Promise<void>[] = [];
      const answers: SectionSeen['answers'] = [];
      const listen = (r: Awaited<ReturnType<Page['waitForResponse']>>) => {
        if (!r.ok() || !lists.holds(new URL(r.url())) || reading.length >= MOST_ANSWERS) return;
        reading.push(r.text().then((text) => { if (text.length <= MOST_ANSWER_CHARS) answers.push({ url: r.url(), text }); }, () => undefined));
      };
      page.on('response', listen);
      try {
        await open(url);
        // On a slow day the list comes long after the page, and scrolling past the empty place would leave without it.
        for (const until = Date.now() + (o.waitMs ?? 25_000); Date.now() < until && !reading.length && !lists.inPage?.(await page.content());) await page.waitForTimeout(500);
        // Scrolled like a person would, because the rest of a section loads on the way down.
        for (let i = 0, still = 0, last = -1; i < MOST_SCROLLS && still < 3; i++) {
          await page.mouse.wheel(0, 1800);
          await page.waitForTimeout(o.scrollMs ?? 1300);
          const at = await page.evaluate(() => Math.round(window.scrollY) + document.documentElement.scrollHeight);
          still = at === last ? still + 1 : 0;
          last = at;
        }
        await person(url);
        const html = await page.content();
        await Promise.all(reading);
        return { url, html, answers };
      } finally {
        page.off('response', listen);
      }
    },
    async product(url, steps) {
      await open(url);
      await page.locator(steps.ready).first().waitFor({ state: 'attached' }).catch(() => undefined);
      const panel = page.locator(steps.panel).first();
      for (let i = 0; i < 3 && !(await panel.isVisible().catch(() => false)); i++) {
        await page.locator(steps.openPanel).first().click().catch(() => undefined);
        await panel.waitFor({ timeout: 5000 }).catch(() => undefined);
      }
      const opened = await panel.isVisible().catch(() => false);
      if (opened && steps.centimetres) await page.locator(steps.centimetres).first().click({ timeout: 3000 }).catch(() => undefined);
      await page.waitForTimeout(Math.min(600, o.settleMs ?? 600));
      const out: PageSource[] = [];
      const buttons = opened && steps.sizeButtons ? page.locator(steps.sizeButtons) : null;
      const sizes = buttons ? Math.min(await buttons.count(), MOST_SIZES) : 0;
      for (let i = 0; i < Math.max(1, sizes); i++) {
        if (sizes) { await buttons!.nth(i).click({ timeout: 3000 }).catch(() => undefined); await page.waitForTimeout(400); }
        out.push({ url: page.url(), text: await page.content(), kind: out.length ? 'panel' : 'page' });
      }
      return out;
    },
    close: () => context.close(),
  };
}
