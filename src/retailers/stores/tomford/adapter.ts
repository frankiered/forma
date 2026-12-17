import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { NOT_A_GARMENT, categoryFrom, plain, titleCase } from '@/server/import/facts';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/** The shop wraps its Product in a WebPage block as `mainEntity`, which the generic reader does not open. */
function productNode($: cheerio.CheerioAPI): Node | null {
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      for (const top of list(JSON.parse($(el).text()))) {
        const inner = isNode(top) && isNode(top.mainEntity) ? top.mainEntity : top;
        if (isNode(inner) && list(inner['@type']).includes('Product')) return inner;
      }
    } catch { /* not valid JSON, so not evidence */ }
  }
  return null;
}

const HOME = 'https://www.tomfordfashion.com';
/** The shop's own sections. Each answers with all its pieces at once. */
const SECTIONS: Partial<Record<CategoryId, string[]>> = {
  tshirt: ['polos-t-shirts'], polo: ['polos-t-shirts', 'knitwear'], shirt: ['shirts'], knitwear: ['knitwear'], jacket: ['outerwear', 'jackets'], trousers: ['pants-shorts'], jeans: ['denim'], shorts: ['pants-shorts'],
};
/** What the shop itself calls a piece, where the words are its own. The name goes first: many say only "Cashmere Crew Neck". */
const SHOP_WORDS: [RegExp, CategoryId][] = [[/^PANTS 5 POCKETS$/, 'jeans'], [/HYBRID|ZIP|HOOD|CREWNECK|V NECK|KNITWEAR/, 'knitwear'], [/TRENCH|COAT|OUTERWEAR|JKT|BLOUSON|SLEEVE UNITS/, 'jacket']];

/** The list gives color only as a code, such as NAA. A few names begin with the color itself: "Washed Black Straight Fit Denim". */
const LEADING = /^(?:washed )?((?:pale )?(?:black|white|grey|navy|blue|indigo|brown|beige|green|red|pink|sand)) /i;

/** The tiles of a section: name, address, price, picture, and the shop's own word for the garment. */
function listed(html: string, wanted: CategoryId): ListedPiece[] {
  return html.split('<div class="product" data-pid="').slice(1).flatMap((tile): ListedPiece[] => {
    const link = /<a class="link" href="(\/en-us\/[^"?]+\/[\w-]+\.html)[^"]*">([^<]+)</.exec(tile);
    if (!link) return [];
    const name = plain(link[2]);
    const word = plain(/"item_category3":"([^"]{0,60})"/.exec(tile)?.[1], 60).toUpperCase();
    const kind = categoryFrom(name) ?? SHOP_WORDS.find(([words]) => words.test(word))?.[1] ?? categoryFrom(word);
    if (!name || (kind ? kind !== wanted : NOT_A_GARMENT.test(name))) return [];
    // The first price is the one to pay. A reduced piece names its old price after it.
    const price = /<span class="value" content="(\d+(?:\.\d{1,2})?)">\s*\$/.exec(tile)?.[1];
    return [{
      url: tomford.canonical(new URL(link[1]!, HOME)), title: titleCase(name), brand: 'Tom Ford', category: wanted, currency: 'USD', text: word.toLowerCase(),
      imageUrl: /https:\/\/cdn\.media\.amplience\.net\/i\/tom_ford\/[\w-]+/.exec(tile)?.[0] ?? null,
      variants: [{ colour: titleCase(LEADING.exec(name)?.[1] ?? ''), size: '', price: price ? Number(price) : null, availability: 'unknown' }],
    }];
  });
}

const tomford: StoreAdapter = {
  id: 'tomford', label: 'Tom Ford', matches: onHost('tomfordfashion.com'), canonical: withoutQuery,
  async read(net, url, { fresh }) {
    const page = await net.get(url, { fresh });
    return [{ url, text: page.text, kind: 'page' }];
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const product = productNode($);
    const offer = list(product?.offers).find(isNode);
    const price = typeof offer?.price === 'string' && /^\d+(\.\d{1,2})?$/.test(offer.price) ? Number(offer.price) : null;
    const currency = plain(offer?.priceCurrency, 3).toUpperCase();
    const stock = /outofstock/i.test(String(offer?.availability)) ? 'out_of_stock' : 'unknown';
    const colour = titleCase(plain($('[data-attr="color"] .js-variant-color').first().text(), 40));
    const description = cheerio.load(`<div>${String(product?.description ?? '')}</div>`)('p,div').toArray().map((e) => cheerio.load(e).text().trim()).filter(Boolean);
    const text = [...new Set(description)].join('\n');
    // One entry per size. The shop marks a size it cannot sell with `disabled` and the words Out of Stock.
    const sizes = $('[data-attr="size"] li.size-attr-item').toArray().map((li) => ({ size: plain($(li).find('.size-value').attr('data-attr-value'), 20), gone: $(li).is('.disabled, [disabled]') || /out of stock/i.test($(li).text()) }));
    const variant = (size: string, availability: ParsedVariant['availability']): ParsedVariant => ({ colour, size, price, currency, availability, note: '', url });
    const variants = sizes.length ? sizes.filter((s) => s.size).map((s) => variant(s.size, s.gone ? 'out_of_stock' : 'in_stock')) : product ? [variant('', stock)] : [];
    const images = list(product?.image).map((i) => plain(i, 1000)).filter((i) => /^https:\/\//.test(i));
    const crumbs = list($('script[type="application/ld+json"]').toArray().flatMap((el) => { try { return list(JSON.parse($(el).text())); } catch { return []; } }).find((n) => isNode(n) && n.breadcrumb)).filter(isNode);
    const trail = crumbs.flatMap((c) => list(isNode(c.breadcrumb) ? c.breadcrumb.itemListElement : [])).flat().filter(isNode).map((i) => plain(i.name, 60));
    const notes = price === null && variants.length ? ['The page shows no price.'] : [];
    return {
      ...assemble({
        retailer: 'tomford', url, title: plain(product?.name) || plain($('h1').first().text()), brand: 'Tom Ford', category: categoryFrom(`${plain(product?.name)} ${trail.at(-1) ?? ''}`) ?? undefined, reference: plain(product?.sku, 60), imageUrl: images[0] ?? null, variants, notes, fetchedAt, fitText: '',
      }, text, []),
      images,
    };
  },
  lists: {
    categories: Object.keys(SECTIONS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      for (const section of SECTIONS[category] ?? []) {
        try {
          const { text } = await net.get(`${HOME}/en-us/men/ready-to-wear/${section}/?start=0&sz=150`);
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
};

export default tomford;
