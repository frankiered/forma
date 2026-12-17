import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { NOT_A_GARMENT, categoryFrom, compositionFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { FetchProblem } from '@/server/net/problem';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The page carries its own state as one JSON assignment. Only `page.data`, the product being shown, is used. */
function pageProduct($: cheerio.CheerioAPI): Node | null {
  for (const el of $('script:not([src])').toArray()) {
    const text = $(el).text();
    const at = text.indexOf('window.__INITIAL_STATE__=');
    if (at < 0) continue;
    try {
      const state: unknown = JSON.parse(text.slice(at + 25).trim().replace(/;$/, '').replace(/([:[,])undefined\b/g, '$1null'));
      const data = isNode(state) && isNode(state.page) ? state.page.data : null;
      return isNode(data) ? data : null;
    } catch { /* not the state we know, so it is not evidence */ }
  }
  return null;
}

/** The shop's own sections, with the second page where there is one. Shorts have no section while they are out of season. */
const SECTIONS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['t-shirts'], polo: ['t-shirts/polos', 'knitwear/polos'], shirt: ['shirts', 'overshirts'], knitwear: ['knitwear', 'knitwear?page=2', 'sweatshirts'],
  jacket: ['jackets', 'overshirts'], trousers: ['pants', 'pants?page=2'], jeans: ['pants/jeans'],
};
const words = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}(?: [^>]*)?>([^<]*)</${tag}>`, 'g'))].map((m) => plain(m[1], 600));

/** The cards of a section. The page's own data leaves the products out, so they are read from the markup: name, what it is, a description, price and color. */
function listed(html: string, wanted: CategoryId): ListedPiece[] {
  return html.split('<article').slice(1).flatMap((part): ListedPiece[] => {
    const card = part.split('</article>')[0]!;
    const href = /href="(\/en\/us\/[\w-]+)"/.exec(card)?.[1];
    const name = plain(/aria-label="Go to ([^"]+) product page"/.exec(card)?.[1], 80);
    // A card may start with a badge such as "Coming soon", so the name is found first and the rest follows it.
    const lines = words(card, 'p');
    const at = lines.indexOf(name);
    if (!href || !name || at < 0) return [];
    const [what = '', about = ''] = lines.slice(at + 1);
    const title = `${name} ${what}`.trim();
    const kind = categoryFrom(what);
    if (kind ? kind !== wanted : NOT_A_GARMENT.test(title)) return [];
    // A reduced piece shows the old price too, which is always the higher one.
    const prices = words(card, 'span').flatMap((s) => { const m = /^(\d{1,3}(?:[ ,]?\d{3})*(?:\.\d{2})?) ?USD$/.exec(s); return m ? [Number(m[1]!.replace(/[ ,]/g, ''))] : []; });
    const composition = compositionFrom(about);
    return [{
      url: nn07.canonical(new URL(href, 'https://www.nn07.com')), title, brand: 'NN.07', category: wanted, currency: 'USD', imageUrl: /<img[^>]* src="(https:\/\/[^"?]+)/.exec(card)?.[1] ?? null,
      ...(composition ? { composition } : {}), text: about.slice(0, 500),
      variants: [{ colour: titleCase(plain(/alt="Color: ([^"#]+)/.exec(card)?.[1], 80)), size: '', price: prices.length ? Math.min(...prices) : null, availability: 'unknown' }],
    }];
  });
}

const nn07: StoreAdapter = {
  id: 'nn07', label: 'NN.07', matches: onHost('nn07.com'),
  // The shop has one storefront per region. The US one quotes dollars.
  canonical: (url) => `https://www.nn07.com/en/us/${url.pathname.replace(/^\/[a-z]{2}\/[a-z]{2}\//, '').replace(/^\//, '').replace(/\/$/, '')}`,
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  lists: {
    categories: Object.keys(SECTIONS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      for (const section of SECTIONS[category] ?? []) {
        try {
          const { text } = await net.get(`https://www.nn07.com/en/us/${section}`);
          answered = true;
          for (const p of listed(text, category)) if (!found.has(p.url)) found.set(p.url, p);
        } catch (error) {
          problem ??= error;
          // A section that is gone for the season does not cost the others. After any other answer the shop is asked nothing more.
          if (!(error instanceof FetchProblem) || error.code !== 'not_found') break;
        }
      }
      if (problem && !answered) throw problem;
      return [...found.values()].slice(0, 150);
    },
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    // Each color has its own page, and the product data lists them all with the address of each.
    const offerUrls = $('script[type="application/ld+json"]').toArray().flatMap((el) => [...$(el).text().matchAll(/"offers"\s*:\s*\{[^{}]*?"url"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!));
    const all = linked?.variants ?? [];
    const here = withoutQuery(new URL(url));
    const own = offerUrls.length === all.length ? all.flatMap((v, i) => (withoutQuery(new URL(offerUrls[i]!, url)) === here ? [{ ...v, url: here }] : [])) : all;
    const variants = own.map((v) => ({ ...v, colour: titleCase(plain(v.colour.replace(/\s*#\d+$/, ''), 80)) }));
    const data = pageProduct($);
    const attributes = isNode(data?.customAttributes) ? data.customAttributes : {};
    const text = (key: string) => (typeof attributes[key] === 'string' ? (attributes[key] as string) : '');
    const type = isNode(attributes.saProductType) ? plain(attributes.saProductType.displayText, 40) : '';

    const title = linked?.name ?? '';
    const category = categoryFrom(`${title} ${type}`) ?? undefined;
    const notes: string[] = [];
    const sizes = [...new Set(variants.map((v) => v.size).filter(Boolean))];
    const ours = new Set($('script[type="application/ld+json"]').toArray().flatMap((el) => [...$(el).text().matchAll(/"sku"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!)));
    const owns = Array.isArray(data?.variations) && data.variations.some((x) => isNode(x) && typeof x.sku === 'string' && ours.has(x.sku));
    let charts: ReturnType<typeof parseChart>[] = [];
    if (data && Array.isArray(data.measurementChart) && data.measurementChart.length) {
      if (!owns) notes.push('The measurements on the page belong to another product, so they were ignored.');
      else {
        const rows = (data.measurementChart as unknown[]).filter(isNode).map((r) => ({ label: plain(r.key, 60), cells: (Array.isArray(r.data) ? r.data : []).filter(isNode) }));
        const header = [...new Set(rows.flatMap((r) => r.cells.map((c) => plain(c.key, 20))))];
        const grid = [['Size', ...header], ...rows.map((r) => [r.label, ...header.map((s) => {
          // Each value reads "centimeters / inches".
          const cm = /^\s*(\d+(?:\.\d+)?)\s*\/\s*\d/.exec(String(r.cells.find((c) => plain(c.key, 20) === s)?.value ?? ''))?.[1];
          return cm ? `${cm} cm` : '';
        })])];
        charts = [parseChart(grid, { category, unit: 'cm', kind: 'garment_flat', knownSizes: sizes, context: 'Garment measurements, centimeters', reliability: 'retailer_product' })];
      }
    }
    const material = text('saMaterialDetails').split('\n').map((l) => l.trim()).filter(Boolean).join(', ');
    const fit = text('saFitDetails').split('\n').map((l) => l.trim()).filter(Boolean);
    return assemble({
      retailer: 'nn07', url, title, brand: 'NN.07', variants, fetchedAt, notes, composition: material, fitText: plain(fit.join('. '), 400),
      category, imageUrl: linked?.image ?? null, ...(linked?.image ? { images: [linked.image] } : {}),
    }, `${linked?.description ?? ''}. ${fit.join('. ')}. ${material}`, charts);
  },
};

export default nn07;
