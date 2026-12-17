import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { ListedPiece, StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, withoutQuery } from '@/retailers/shared';
import { NOT_A_GARMENT, categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import type { ParsedVariant } from '@/server/import/types';
import { FetchProblem } from '@/server/net/problem';

const HOME = 'https://www.theoutnet.com';
/** The shop's own sections and how many pages of each are read. A page holds twelve pieces, so only those in stock are asked for. robots.txt allows one filter. */
const SECTIONS: Partial<Record<CategoryId, [section: string, pages: number][]>> = {
  tshirt: [['tops/t-shirts', 3]], polo: [['tops/polo-shirts', 3]], shirt: [['tops', 3]], knitwear: [['knitwear', 2], ['tops/hoodies', 1]],
  jacket: [['coats-and-jackets', 2], ['coats-and-jackets/blazers', 1]], trousers: [['pants', 3]], jeans: [['jeans', 3]], shorts: [['shorts', 3]],
};

/** The shop's offers name their size and colour only in the offer address, e.g. `?Shirt+Size=M&Color=Black`. */
function fromAddress(address: string, key: RegExp): string {
  try {
    for (const [name, value] of new URL(address).searchParams) if (key.test(name)) return plain(value, 40);
  } catch { /* an unreadable address names nothing */ }
  return '';
}

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The page data of the shop's framework is one flat list. An object names its keys and its values by their place in it: {"_5": 9}.
 * Only the places that are asked for are opened, because a page holds thousands.
 */
function pageData(html: string) {
  let flat: unknown[] = [];
  const start = html.indexOf('streamController.enqueue("');
  try {
    flat = JSON.parse((JSON.parse(html.slice(html.indexOf('"', start), html.indexOf(');</script>', start))) as string).split('\n')[0]!) as unknown[];
  } catch { /* no page data, so nothing is listed */ }
  const open = (place: unknown): unknown => (Array.isArray(flat) && typeof place === 'number' && place >= 0 ? flat[place] : undefined);
  const get = (from: unknown, ...names: string[]): unknown => names.reduce<unknown>((node, name) => (isNode(node) ? open(node[Object.keys(node).find((k) => open(Number(k.slice(1))) === name) ?? '']) : undefined), from);
  const all = (from: unknown): unknown[] => (Array.isArray(from) && typeof from[0] !== 'string' ? from.map(open) : []);
  return { root: open(0), get, all, values: (from: unknown) => (isNode(from) ? Object.values(from).map(open) : []) };
}

function listed(html: string, wanted: CategoryId): { pieces: ListedPiece[]; cursor: string } {
  const { root, get, all, values } = pageData(html);
  const products = values(get(root, 'loaderData')).map((route) => get(route, 'collection', 'products')).find(isNode);
  const pieces = all(get(products, 'nodes')).flatMap((p): ListedPiece[] => {
    const [title, type, handle] = [plain(get(p, 'title')), plain(get(p, 'productType'), 80), plain(get(p, 'handle'), 200)];
    const kind = categoryFrom(title) ?? categoryFrom(type);
    if (!title || !/^[\w-]+$/.test(handle) || (kind ? kind !== wanted : NOT_A_GARMENT.test(`${title} ${type}`))) return [];
    // Each option names the first piece to be had with it, which gives every size of the first color and one size of the others.
    const options = all(get(p, 'options'));
    const seen = new Map<string, ListedPiece['variants'][number]>();
    const pictures = new Map<string, string>();
    let currency = '';
    for (const v of options.flatMap((o) => all(get(o, 'optionValues'))).map((o) => get(o, 'firstSelectableVariant')).filter(isNode)) {
      const chosen = all(get(v, 'selectedOptions')).map((o) => [plain(get(o, 'name'), 40), plain(get(o, 'value'), 40)] as const);
      const named = (words: RegExp) => chosen.find(([name]) => words.test(name))?.[1] ?? '';
      const [amount, stock, length] = [Number(get(v, 'price', 'amount')), get(v, 'availableForSale'), named(/inseam|length/i)];
      currency ||= plain(get(v, 'price', 'currencyCode'), 3).toUpperCase();
      const [colour, picture] = [titleCase(named(/colou?r/i)), plain(get(v, 'image', 'url'), 500)];
      if (colour && picture.startsWith('https://') && !pictures.has(colour)) pictures.set(colour, picture);
      seen.set(plain(get(v, 'id'), 80) || chosen.join(), {
        colour, size: named(/^(?!.*(inseam|length)).*(size|waist)/i).slice(0, 20), ...(length ? { length: length.slice(0, 20) } : {}),
        price: amount > 0 ? amount : null, availability: stock === true ? 'in_stock' : stock === false ? 'out_of_stock' : 'unknown',
      });
    }
    const variants = [...seen.values()].slice(0, 60);
    // Where colors or lengths multiply the sizes, the list leaves some out. One entry without a size says so, for each color.
    if (variants.length < options.reduce<number>((n, o) => n * (all(get(o, 'optionValues')).length || 1), 1)) {
      for (const colour of new Set(variants.map((v) => v.colour))) variants.push({ colour, size: '', price: variants.find((v) => v.colour === colour)!.price, availability: 'unknown' });
    }
    const image = plain(get(all(get(p, 'images', 'nodes'))[0], 'url'), 500);
    return [{
      url: theOutnet.canonical(new URL(`/en-us/products/${handle}`, HOME)), title, brand: plain(get(p, 'vendor'), 80), category: wanted, currency, text: type, imageUrl: image.startsWith('https://') ? image : null,
      ...(pictures.size > 1 ? { pictures: [...pictures].slice(0, 20).map(([colour, imageUrl]) => ({ colour, imageUrl })) } : {}),
      variants: variants.length ? variants : [{ colour: '', size: '', price: null, availability: 'unknown' }],
    }];
  });
  return { pieces, cursor: get(products, 'pageInfo', 'hasNextPage') === true ? plain(get(products, 'pageInfo', 'endCursor'), 500) : '' };
}

/**
 * The shop's advice on the fit, such as "Fits true to size, take your normal size". It stands with each size of the piece, now and then in another language,
 * so the first one in English counts. What it says about the model is about a person and is left out.
 */
function fitAdvice({ get, all }: ReturnType<typeof pageData>, product: unknown): string {
  const sizes = [get(product, 'selectedOrFirstAvailableVariant'), ...all(get(product, 'options')).flatMap((o) => all(get(o, 'optionValues'))).map((o) => get(o, 'firstSelectableVariant'))];
  const said = sizes.map((v) => get(v, 'sizeAndFit', 'value')).filter((s): s is string => typeof s === 'string' && !/\b(Das Model|trägt|Le mannequin|La modelo|Il modello)\b/i.test(s));
  return plain((said[0] ?? '').split('\n').filter((line) => !/\bmodel\b/i.test(line)).join('. '), 400);
}

/** One variant per offer in the page's Product data. The shared reader drops the offer address, which is where this shop puts the size. */
function offersOf($: cheerio.CheerioAPI, pageUrl: string): ParsedVariant[] {
  const products: Node[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data: unknown = JSON.parse($(el).text());
      for (const n of Array.isArray(data) ? data : [data]) if (isNode(n) && n['@type'] === 'Product') products.push(n);
    } catch { /* not valid JSON, so not evidence */ }
  });
  const offers = [products[0]?.offers].flat().filter(isNode).slice(0, 100);
  return offers.map((o) => {
    const address = plain(o.url, 1000);
    const price = typeof o.price === 'number' && o.price >= 0 && o.price < 100_000 ? o.price : null;
    const stock = String(o.availability ?? '').replace(/^.*\//, '');
    return {
      colour: titleCase(fromAddress(address, /colou?r/i)), size: fromAddress(address, /size/i).slice(0, 20), price, currency: plain(o.priceCurrency, 3).toUpperCase(),
      availability: /^(InStock|LimitedAvailability)$/.test(stock) ? 'in_stock' : /^(OutOfStock|SoldOut)$/.test(stock) ? 'out_of_stock' : 'unknown', note: '', url: pageUrl,
    };
  });
}

/** Sells men's and women's designer goods at reduced prices. The goods are new. */
const theOutnet: StoreAdapter = {
  id: 'theoutnet', label: 'THE OUTNET', matches: onHost('theoutnet.com'),
  // The shop answers with and without "www". One product keeps one address.
  canonical: (url) => withoutQuery(new URL(`${url.pathname}${url.search}`, HOME)),
  async read(net, url, { fresh }) {
    return [{ url, text: (await net.get(url, { fresh })).text, kind: 'page' }];
  },
  lists: {
    categories: Object.keys(SECTIONS) as CategoryId[],
    async read(net, category) {
      const found = new Map<string, ListedPiece>();
      let problem: unknown;
      let answered = false;
      sections: for (const [section, pages] of SECTIONS[category] ?? []) {
        let next = '';
        for (let page = 0; page < pages; page++) {
          try {
            const { text } = await net.get(`https://theoutnet.com/en-us/men/clothing/${section}?filter.available=true${next && `&direction=next&cursor=${encodeURIComponent(next)}`}`);
            answered = true;
            const { pieces, cursor } = listed(text, category);
            for (const p of pieces) if (!found.has(p.url)) found.set(p.url, p);
            next = cursor;
            if (!next) break;
          } catch (error) {
            problem ??= error;
            // A section that is gone for the season does not cost the others. After any other answer the shop is asked nothing more.
            if (!(error instanceof FetchProblem) || error.code !== 'not_found') break sections;
            break;
          }
        }
      }
      if (problem && !answered) throw problem;
      return [...found.values()].slice(0, 150);
    },
  },
  parse(sources, url, fetchedAt) {
    const html = sources.find((s) => s.kind === 'page')?.text ?? '';
    const $ = cheerio.load(html);
    const linked = linkedProduct($, url);
    const data = pageData(html);
    const piece = data.values(data.get(data.root, 'loaderData')).map((route) => data.get(route, 'product')).find(isNode);
    const variants = offersOf($, url);
    // The last size of a piece has an address without its size, so the page data says which one it is.
    if (variants.length === 1 && !variants[0]!.size) {
      const chosen = data.all(data.get(piece, 'selectedOrFirstAvailableVariant', 'selectedOptions')).map((o) => [plain(data.get(o, 'name'), 40), plain(data.get(o, 'value'), 40)] as const);
      variants[0]!.size = chosen.find(([name]) => /size|waist/i.test(name))?.[1].slice(0, 20) ?? '';
      variants[0]!.colour ||= titleCase(chosen.find(([name]) => /colou?r/i.test(name))?.[1] ?? '');
    }
    const title = linked?.name || plain($('h1').first().text());
    return assemble({
      retailer: 'theoutnet', url, title, brand: linked?.brand ?? '', country: /^\/[a-z]{2}-([a-z]{2})\//.exec(new URL(url).pathname)?.[1]?.toUpperCase() ?? '',
      composition: linked?.composition, imageUrl: linked?.image ?? null, variants, fetchedAt, condition: 'new', category: categoryFrom(title) ?? undefined,
      fitText: fitAdvice(data, piece),
    }, linked?.description ?? '', []);
  },
};

export default theOutnet;
