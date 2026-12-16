import type { CheerioAPI } from 'cheerio';
import { gtinFrom, plain, titleCase } from './facts';
import type { Availability, ParsedVariant } from './types';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const typed = (n: Node, type: string) => asList(n['@type']).some((t) => String(t).replace(/^.*\//, '') === type);

export interface LinkedProduct {
  name: string; brand: string; description: string; composition: string; image: string | null; url: string; variants: ParsedVariant[];
  /** `mpn` is the maker's own code. `sku` is only the shop's stock number. */
  mpn: string; sku: string;
}

const readAvailability = (v: unknown): Availability => {
  const s = String(v ?? '').replace(/^.*\//, '').toLowerCase();
  if (/^(instock|limitedavailability|onlineonly|instoreonly)$/.test(s)) return 'in_stock';
  return /^(outofstock|soldout|discontinued)$/.test(s) ? 'out_of_stock' : 'unknown';
};
const readPrice = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+([.,]\d{1,2})?\s*$/.test(v) ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) && n >= 0 && n < 100_000 ? n : null;
};

function variantsOf(p: Node, pageUrl: string): ParsedVariant[] {
  const colour = titleCase(plain(p.color, 80));
  const sizes = asList(p.size).map((s) => plain(isNode(s) ? s.name : s, 20)).filter(Boolean);
  const offers = asList(p.offers).filter(isNode).flatMap((o) => (typed(o, 'AggregateOffer') && asList(o.offers).length ? asList(o.offers).filter(isNode) : [o]));
  const sizeOf = (o: Node) => plain(isNode(o.size) ? o.size.name : (o.size ?? (isNode(o.itemOffered) ? o.itemOffered.size : '')), 20);
  const from = (o: Node | undefined, size: string, note = '', stock?: Availability): ParsedVariant => ({
    colour, size, price: o && !typed(o, 'AggregateOffer') ? readPrice(o.price) : null, currency: plain(o?.priceCurrency, 3).toUpperCase(), availability: stock ?? readAvailability(o?.availability), note, url: pageUrl, ...codeOf(o, sizes.length > 1),
  });
  function codeOf(o: Node | undefined, manySizes: boolean): { gtin?: string } {
    // A barcode belongs to one size. On a run of sizes only the offer's own code counts.
    const own = [o, ...(manySizes ? [] : [p])].filter(isNode).flatMap((n) => [n.gtin, n.gtin13, n.gtin12, n.gtin14, n.gtin8]).map(gtinFrom).find(Boolean);
    return own ? { gtin: own } : {};
  }
  // One offer for a whole run of sizes proves the colour is sold, not that a given size is there.
  if (sizes.length > 1) {
    // Several offers belong to a size only when they name it.
    if (offers.length > 1) return sizes.map((s) => from(offers.find((o) => sizeOf(o).toLowerCase() === s.toLowerCase()), s, offers.some((o) => sizeOf(o).toLowerCase() === s.toLowerCase()) ? '' : 'The shop does not say which price and stock belong to this size.'));
    return sizes.map((s) => {
      const stock = readAvailability(offers[0]?.availability);
      return stock === 'in_stock' ? from(offers[0], s, 'The shop lists stock by color, not by size.', 'unknown') : from(offers[0], s);
    });
  }
  if (!offers.length) return colour || sizes.length ? [from(undefined, sizes[0] ?? '')] : [];
  return offers.map((o) => from(o, sizes[0] ?? sizeOf(o)));
}

/** Reads schema.org Product data. Broken blocks are skipped. */
export function linkedProduct($: CheerioAPI, pageUrl: string): LinkedProduct | null {
  const nodes: Node[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      for (const top of asList(JSON.parse($(el).text()))) if (isNode(top)) nodes.push(top, ...[...asList(top['@graph']), ...asList(top.mainEntity)].filter(isNode));
    } catch { /* not valid JSON, so not evidence */ }
  });
  const product = nodes.find((n) => typed(n, 'ProductGroup')) ?? nodes.find((n) => typed(n, 'Product'));
  if (!product) return null;
  const children = asList(product.hasVariant).filter(isNode);
  const composition = [...asList(product.additionalProperty), ...children.flatMap((c) => asList(c.additionalProperty))].filter(isNode).find((p) => /composition|material/i.test(String(p.propertyID ?? p.name)));
  const image = asList(product.image)[0] ?? asList(children[0]?.image)[0];
  const imageUrl = plain(isNode(image) ? image.url : image, 1000);
  return {
    name: plain(product.name), brand: plain(isNode(product.brand) ? product.brand.name : product.brand, 80), description: plain(product.description, 2000),
    composition: plain(composition?.value ?? product.material, 200), image: /^https:\/\//.test(imageUrl) ? imageUrl : null, url: plain(product.url, 1000), mpn: plain(product.mpn, 80), sku: plain(product.sku, 80),
    variants: (children.length ? children : [product]).flatMap((c) => variantsOf(c, pageUrl)).slice(0, 400),
  };
}
