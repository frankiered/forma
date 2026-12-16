import { storeById } from '@/retailers';
import { productAddress, samePage } from '../ai/address';
import type { ParsedMeasurement, ParsedProduct } from '../import/types';
import { alike, brandKey, codeKey, colourKey, fabricsDiffer, gtinKey, seasonKey, sizeFacts, styleKey } from './names';

/** A number that was copied before carries its first source along. */
export interface ListedMeasurement extends ParsedMeasurement { origin?: 'import' | 'paste' | 'manual' | 'ai'; sourceUrl?: string; store?: string }
export interface Listing extends Omit<ParsedProduct, 'measurements'> { id: string; measurements: ListedMeasurement[] }

export interface Sameness {
  verdict: 'same' | 'alternative' | 'different';
  proof: 'barcode' | 'style' | null;
  /** The colors the proof is about, as the first listing names them. */
  colours: string[];
  /** The style is proven but one of them is a single item, so its numbers may be shown as support. */
  supports: boolean;
  reasons: string[];
}

const MADE_FOR_ONE = /\b(altered|made[- ]to[- ]measure|bespoke|custom(?:[- ]?(?:made|fitted|tailored|ized|ised)))\b/i;
const HAD_AN_OWNER = /\b(?:been|was|only|gently|barely|never)\s+(?:worn|washed|hemmed|shortened)\b|\bpre[- ]?owned\b|\bsecond[- ]?hand\b/i;

/** Why a listing is one single piece and not a product with many units. Null when it is an ordinary product. */
function singleItem(p: Listing): string | null {
  const store = storeById(p.retailer);
  const condition = p.condition && p.condition !== 'unknown' ? p.condition : store?.condition;
  const notes = `${p.title.slice(0, 300)} ${p.notes.join(' ').slice(0, 2000)}`;
  if (MADE_FOR_ONE.test(`${notes} ${p.fitText.slice(0, 2000)}`)) return 'One of them was altered or made for one person, so it is a single item.';
  if (condition === 'used' || p.sold || HAD_AN_OWNER.test(notes)) return 'One of them is a used or one-off piece, so it is a single item.';
  return condition === 'mixed' ? 'One page does not say whether the piece is new, so it is treated as a single item.' : null;
}

function variantsOf(p: Listing) {
  return p.variants.slice(0, 400).map((v) => ({ name: v.colour, code: codeKey(v.colourCode), colour: colourKey(v.colour), gtin: gtinKey(v.gtin), size: sizeFacts(v.size, v.length) }));
}
type Variants = ReturnType<typeof variantsOf>;

/** Colors both listings have for certain: by color code, or by a clear name that stands for one code only. */
function sharedColours(a: Variants, b: Variants): string[] {
  const codesOf = (vs: Variants, colour: string) => new Set(vs.filter((v) => v.colour === colour && v.code).map((v) => v.code!));
  const codes = new Set(b.map((v) => v.code).filter(Boolean));
  const names = new Set(b.map((v) => v.colour).filter(Boolean));
  const shared = a.filter((v) => {
    if (v.code && codes.has(v.code)) return true;
    if (!v.colour || !names.has(v.colour)) return false;
    const [x, y] = [codesOf(a, v.colour), codesOf(b, v.colour)];
    return x.size <= 1 && y.size <= 1 && !(x.size && y.size);
  });
  return [...new Set(shared.map((v) => v.name))];
}

function contradictions(a: Listing, b: Listing, va: Variants, vb: Variants): { against: string[]; notes: string[] } {
  const against: string[] = [];
  const notes: string[] = [];
  const compare = (what: string, x: string, y: string, differ: boolean, why: string) => {
    if (x && y) { if (differ) against.push(why); } else if (x || y) notes.push(`Only one page states ${what}.`);
  };
  if (a.category !== b.category) against.push('They are different kinds of garment.');
  compare('the fabric', a.composition, b.composition, fabricsDiffer(a.composition, b.composition), 'The fabric is different.');
  const hem = (p: Listing) => (p.hemType === 'unknown' ? '' : p.hemType);
  compare('the hem', hem(a), hem(b), hem(a) !== hem(b), 'The hem is different.');
  if (a.cut !== b.cut) against.push('The cut is different.');
  const [sa, sb] = [seasonKey(a.season), seasonKey(b.season)];
  compare('the season', sa, sb, sa !== sb, 'They are from different seasons.');

  const set = (vs: Variants, key: 'system' | 'length') => new Set(vs.flatMap((v) => (v.size ? [v.size[key]] : [])));
  const apart = (x: Set<string>, y: Set<string>) => x.size > 0 && y.size > 0 && ![...x].some((k) => y.has(k));
  const only = (x: Set<string>, y: Set<string>, ...names: string[]) => [...x, ...y].every((k) => names.includes(k));
  const [la, lb] = [set(va, 'length'), set(vb, 'length')];
  if (apart(la, lb)) (only(la, lb, '', 'regular') ? notes : against).push(only(la, lb, '', 'regular') ? 'Only one page names the length option.' : 'The length options are different. Short, regular and tall are not the same garment.');
  const [ya, yb] = [set(va, 'system'), set(vb, 'system')];
  if (apart(ya, yb)) {
    const unnamed = [ya, yb].some((s) => only(s, new Set(), 'number')) && !ya.has('letter') && !yb.has('letter');
    (unnamed ? notes : against).push(unnamed ? 'Only one page names the size system.' : 'The sizes are in different systems.');
  }
  return { against, notes };
}

/**
 * Whether two listings are the same garment. It takes a barcode, or the brand with the manufacturer's style code and a color that is certain,
 * and nothing that speaks against it. A shop's own stock number and a similar name prove nothing.
 */
export function sameProduct(a: Listing, b: Listing): Sameness {
  const result = (verdict: Sameness['verdict'], reasons: string[], more: Partial<Sameness> = {}): Sameness => ({ verdict, proof: null, colours: [], supports: false, reasons, ...more });
  const [pa, pb] = [productAddress(a.url), productAddress(b.url)];
  if (pa && pb && samePage(pa, pb)) return result('same', ['Both are the same page.']);

  const [va, vb] = [variantsOf(a), variantsOf(b)];
  const [ba, bb] = [brandKey(a.brand), brandKey(b.brand)];
  const sameBrand = !!ba && ba === bb;
  const [ca, cb] = [styleKey(a.styleCode), styleKey(b.styleCode)];
  const sameStyle = sameBrand && !!ca && ca === cb;

  const byCode = new Map(vb.flatMap((v) => (v.gtin ? [[v.gtin, v] as const] : [])));
  const scanned = va.flatMap((v) => (v.gtin && byCode.has(v.gtin) ? [{ x: v, y: byCode.get(v.gtin)! }] : []));
  const colours = scanned.length ? [...new Set(scanned.map((s) => s.x.name))] : sameStyle ? sharedColours(va, vb) : [];
  const proof = scanned.length ? 'barcode' : colours.length ? 'style' : null;

  if (!proof) {
    if (sameStyle) return result('alternative', ['The brand and style code are the same, but the color is not certain to be the same.']);
    if (ba && bb && !sameBrand) return result('different', ['The brands are different.']);
    if (a.category === b.category && alike(a.title, b.title, a.brand)) return result('alternative', [ca && cb ? 'The names are alike, but the style codes are different.' : 'The names are alike, which is not proof. No barcode or style code ties them together.']);
    return result('different', ['Nothing on the two pages ties them together.']);
  }

  const { against, notes } = contradictions(a, b, va, vb);
  if (scanned.some(({ x, y }) => x.size && y.size && x.size.key !== y.size.key)) against.push('The same barcode is on two different sizes.');
  if (proof === 'barcode' && ba && bb && !sameBrand) against.push('The same barcode is on two different brands.');
  if (proof === 'style') {
    const codes = new Map(vb.flatMap((v) => (v.gtin && v.size ? [[`${v.size.key}|${v.code ?? v.colour}`, v.gtin] as const] : [])));
    if (va.some((v) => v.gtin && v.size && (codes.get(`${v.size.key}|${v.code ?? v.colour}`) ?? v.gtin) !== v.gtin)) against.push('The barcodes for the same size and color are different.');
  }
  const why = proof === 'barcode' ? 'The barcode is the same.' : 'The brand, the style code and the color are the same.';
  if (against.length) return result('alternative', [why, ...against, ...notes], { proof, colours });
  const single = singleItem(a) ?? singleItem(b);
  if (single) return result('alternative', [why, single, 'Its measurements can support the others, but they are not the same piece.', ...notes], { proof, colours, supports: true });
  return result('same', [why, ...notes], { proof, colours });
}
