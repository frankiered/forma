import * as cheerio from 'cheerio';
import type { ListedPiece, StoreAdapter, WindowLists } from '@/retailers/contract';
import { assemble, onHost, sizesOf, visibleText, withoutQuery } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { categoryFrom, plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';
import { answersOf, garmentOf } from '@/retailers/window';

interface Size { name?: string; price?: string; isBuyable?: boolean; visibilityValue?: string; skuDimensions?: { dimensionName?: string; value?: number }[] }
interface Bundle {
  sectionNameEN?: string; familyNameEN?: string; productType?: string; name?: string; productUrl?: string;
  bundleProductSummaries?: { name?: string; productUrl?: string; detail?: {
    longDescription?: string; composition?: { composition?: { name?: string; percentage?: string }[] }[];
    colors?: { id?: string; name?: string; sizes?: Size[] }[];
    xmedia?: { path?: string; xmediaItems?: { medias?: { extraInfo?: { originalName?: string; deliveryUrl?: string } }[] }[] }[];
  } }[];
}
type Detail = NonNullable<NonNullable<Bundle['bundleProductSummaries']>[number]['detail']>;
interface Written {
  name?: string; sectionNameEN?: string; familyNameEN?: string; productType?: string; locationPath?: string; detail?: Pick<Detail, 'longDescription' | 'xmedia'>;
  colors?: (NonNullable<Detail['colors']>[number] & { compositionDetail?: { parts?: { areas?: { components?: { material?: string; percentage?: string }[] }[] }[] } })[];
}
/** The first pieces of a section stand in the page itself, in another order. Some sections load nothing after that. */
function written(html: string): { products: Bundle[] } | null {
  const body = /<script id="mdfrontw-state"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!body) return null;
  let products: Written[] | undefined;
  try {
    products = (JSON.parse(body) as { TRANSFER_PRODUCTS_WITH_IDS?: { products?: Written[] } }).TRANSFER_PRODUCTS_WITH_IDS?.products;
  } catch {
    return null;
  }
  if (!products?.length) return null;
  return {
    products: products.map(({ locationPath = '', colors = [], detail, ...p }) => {
      const composition = (colors[0]?.compositionDetail?.parts ?? []).flatMap((part) => (part.areas ?? []).map((area) => ({
        composition: (area.components ?? []).map((c) => ({ name: c.material, percentage: c.percentage?.replace('%', '') })),
      })));
      return { ...p, productUrl: locationPath.replace(/^\/us\//, '').replace(/\?.*$/, ''), bundleProductSummaries: [{ name: p.name, detail: { ...detail, colors, composition } }] };
    }),
  };
}
const section = (path: string) => `https://www.massimodutti.com/us/men/${path}`;
/** What the shop writes under its size guides. Only chest, waist and hip are doubled: its own file calls those contours, and shoulder, thigh and hem widths. */
const ABOUT = 'Garment measurements. The contours have been calculated by measuring the garment flat and multiplying each measurement by two.';

/** The numbers of the size guide, as they stand in the list. Where two colors of one size were measured differently, that one number is left out, because one for both would be wrong. */
function chartOf(colours: NonNullable<Detail['colors']>): ListedPiece['chart'] {
  const sizes = new Map<string, Map<string, number | null>>();
  for (const s of colours.flatMap((c) => c.sizes ?? [])) {
    const size = plain(s.name, 20);
    if (!size) continue;
    const numbers = sizes.get(size) ?? new Map<string, number | null>();
    sizes.set(size, numbers);
    for (const { dimensionName, value } of s.skuDimensions ?? []) {
      const name = plain(dimensionName, 60);
      if (name && typeof value === 'number' && value > 0) numbers.set(name, numbers.has(name) && numbers.get(name) !== value ? null : value);
    }
  }
  const sure = [...sizes].filter(([, numbers]) => [...numbers.values()].some((v) => v !== null));
  const columns = [...new Set(sure.flatMap(([, n]) => [...n.keys()]))].filter((c) => sure.some(([, n]) => typeof n.get(c) === 'number'));
  if (!columns.length) return undefined;
  return { rows: [['Size', ...columns.map((c) => c[0]! + c.slice(1).toLowerCase())], ...sure.map(([size, n]) => [size, ...columns.map((c) => (typeof n.get(c) === 'number' ? `${n.get(c)} cm` : ''))])], about: ABOUT };
}
function pictureOf(detail: Detail, id: string): string {
  const medias = detail.xmedia?.find((m) => m.path === `/${id}`)?.xmediaItems?.flatMap((i) => i.medias ?? []) ?? [];
  // o1 is the garment alone, the picture of the shop's own grid. r1 is a swatch of the fabric.
  const best = medias.find((m) => m.extraInfo?.originalName === 'o1') ?? medias.find((m) => m.extraInfo?.originalName !== 'r1');
  const url = best?.extraInfo?.deliveryUrl ?? '';
  return url.startsWith('https://static.massimodutti.net/') ? `${url}${url.includes('?') ? '&' : '?'}w=800&f=auto` : '';
}

/** A section loads its pieces in portions while it is scrolled, with every color, size, price and most of the size guide. */
const windowLists: WindowLists = {
  sections: {
    tshirt: [section('t-shirts-n1369')], polo: [section('polos-n1407')], shirt: [section('shirts-n1356'), section('overshirts/overshirts-n4949')], knitwear: [section('jumpers-n1384')],
    jacket: [section('jackets-n1372'), section('coats-n1344'), section('jackets/leather-n1375')], trousers: [section('trousers-n1399')], jeans: [section('trousers/jeans-n1405')], shorts: [section('trousers/shorts-n1401')],
  },
  holds: (url) => url.hostname === 'www.massimodutti.com' && /^\/itxrest\/\d+\/catalog\/store\/\d+\/\d+\/productsArray$/.test(url.pathname),
  inPage: written,
  read(seen, category) {
    const pieces = new Map<string, ListedPiece>();
    for (const b of answersOf<{ products?: Bundle[] }>(windowLists, seen).flatMap((a) => a.products ?? [])) {
      const inner = b.bundleProductSummaries?.[0];
      const detail = inner?.detail;
      const title = plain(b.name || inner?.name);
      const path = b.productUrl || inner?.productUrl || '';
      if (b.sectionNameEN !== 'MEN' || b.productType !== 'Clothing' || !title || !detail || !/^[\w-]+-l\d+$/.test(path) || garmentOf(title, plain(b.familyNameEN), category) !== category) continue;
      const url = `https://www.massimodutti.com/us/${path}`;
      if (pieces.has(url)) continue;
      const colours = (detail.colors ?? []).map((c) => ({ ...c, name: titleCase(plain(c.name, 80)) }));
      const variants = colours.flatMap((c) => (c.sizes ?? []).map((s) => ({
        colour: c.name, size: plain(s.name, 20), price: Number(s.price) > 0 ? Number(s.price) / 100 : null,
        availability: s.visibilityValue === 'SHOW' && s.isBuyable ? 'in_stock' as const : s.visibilityValue === 'SOLD_OUT' || s.visibilityValue === 'COMING_SOON' ? 'out_of_stock' as const : 'unknown' as const,
      })));
      if (!variants.length) continue;
      const pictures = colours.flatMap((c) => { const imageUrl = pictureOf(detail, c.id ?? ''); return imageUrl ? [{ colour: c.name, imageUrl }] : []; });
      const parts = detail.composition ?? [];
      const composition = (parts.length === 1 ? parts[0]!.composition ?? [] : []).map((x) => `${plain(x.percentage, 6)}% ${plain(x.name, 40).toLowerCase()}`).join(', ');
      const chart = chartOf(colours);
      pieces.set(url, { url, title, brand: 'Massimo Dutti', category, imageUrl: pictures[0]?.imageUrl ?? null, pictures, currency: 'USD', condition: 'new', composition, text: plain(detail.longDescription, 600), ...(chart ? { chart } : {}), variants });
    }
    return [...pieces.values()];
  },
};

const massimoDutti: StoreAdapter = {
  id: 'massimodutti', label: 'Massimo Dutti', matches: onHost('massimodutti.com'), canonical: withoutQuery, windowLists,
  browser: {
    ready: 'script[type="application/ld+json"]', openPanel: 'size-guide-drawer-wrapper button', panel: '.size-guide-table__row', centimetres: 'equivalence button:has-text("cm")', sizeButtons: '.size-guide-sizes [role="radio"]',
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    const text = visibleText($);
    const notes: string[] = [];
    const title = linked?.name || plain($('h1').first().text());

    // The page and its own data can disagree about stock. Neither side is believed then.
    if (/^(out of stock|sold out)/im.test(text)) {
      const shown = titleCase(/^colou?r\s*:?\s*([^\n]+)$|^colou?r\s*:?\n([^\n]+)/im.exec(text)?.slice(1).find(Boolean) ?? '');
      const affected = variants.filter((v) => v.availability !== 'out_of_stock' && (!variants.some((x) => x.colour === shown) || v.colour === shown));
      for (const v of affected) Object.assign(v, { availability: 'unknown', note: 'The page says out of stock, but its data says in stock.' });
      if (affected.length) notes.push(`The page and its data disagree about stock${shown ? ` for ${shown}` : ''}, so stock is shown as unknown.`);
    }

    const charts = sources.flatMap((s) => {
      const $$ = cheerio.load(s.text);
      const rows = $$('.size-guide-table__row').toArray().map((r) => [$$(r).find('.size-guide-table__label').text().trim(), $$(r).find('.size-guide-table__cell').text().replace(/\s+/g, ' ').trim()]);
      const size = $$('.size-guide-sizes [role="radio"][aria-checked="true"]').text().trim();
      if (!rows.length || !size) return [];
      const statement = /[^.\n]*contours?[^.\n]*\.?/i.exec(visibleText($$))?.[0] ?? '';
      return [parseChart([['Measurement', size], ...rows as string[][]], { category: categoryFrom(title) ?? undefined, context: `Garment measurements. ${statement}`, knownSizes: sizesOf(variants), reliability: 'retailer_product' })];
    });
    if (!charts.length) notes.push('The size guide was not open on this page, so there are no garment measurements. Open the size guide on the page and read it again.');
    const fit = /^this item [^\n]*(fit|length)[^\n]*$/im.exec(text)?.[0] ?? '';
    const described = text.split('\n').find((l) => /^t-?shirt|made (of|from|with)/i.test(l) && l.length > 20) ?? '';
    const reference = /^ref\.?\s*([\d/]+)/im.exec(text)?.[1] ?? '';
    return assemble({ retailer: 'massimodutti', url, title, brand: 'Massimo Dutti', reference, imageUrl: linked?.image ?? null, variants, fetchedAt, notes, fitText: plain(`${fit} ${described}`, 400) }, `${linked?.name ?? ''}. ${described} ${fit}`, charts);
  },
};

export default massimoDutti;
