import { categoryField } from '@/domain/categories';
import { formatNumber, parseLength, tidy, toCm } from '@/engine/units';
import { readLabel } from '../import/chart';
import { readSize } from '../search/size';
import type { AnswerProduct } from './answer';
import { implausible } from './ranges';
import { letters } from './text';

export interface Claim { field: string; size: string | null; value: number | string; unit: 'cm' | 'in' | null; currency: string | null; quote: string }
/** What a claim comes down to. `shown` is false when the quote does not carry the value. */
export interface Fact { field: string; label: string; size: string | null; value: string; cm: number | null; originalValue: number | null; originalUnit: 'cm' | 'in' | null; doubt: string | null }
export type Checked = { fact: Fact } | { label: string; value: string; why: string };

const FACT_NAMES = new Map(Object.entries({
  composition: 'composition', fabric: 'composition', material: 'composition', materials: 'composition', fabriccomposition: 'composition', hemtype: 'hemType', hemshape: 'hemType', hemstyle: 'hemType', price: 'price', currentprice: 'price',
  availability: 'availability', stock: 'availability', instock: 'availability', stockstatus: 'availability', stylecode: 'styleCode', stylenumber: 'styleCode', manufacturerstylecode: 'styleCode',
}));
const FACT_LABELS: Record<string, string> = { composition: 'Fabric', hemType: 'Hem shape', price: 'Price', availability: 'Stock', styleCode: 'Style code' };
const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875, '⅓': 1 / 3, '⅔': 2 / 3 };
const NO_QUOTE = 'The quote does not show this, so it could not be checked.';

/** Numbers as a page prints them, such as 20 1/2, 20½, 52,5 and 1,299.00. */
function numbersIn(text: string): { value: number; unit: 'cm' | 'in' | null }[] {
  const pattern = /(\d+(?:[.,]\d+)?)(?:\s+(\d+)\/(\d+)|\s*([¼½¾⅛⅜⅝⅞⅓⅔]))?\s*(cms?\b|centimet|in\b|inch|"|”|″)?/gi;
  return [...text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').matchAll(pattern)].map((m) => ({
    value: Number(m[1]!.replace(',', '.')) + (m[2] && Number(m[3]) ? Number(m[2]) / Number(m[3]) : m[4] ? FRACTIONS[m[4]]! : 0),
    unit: !m[5] ? null : /^c/i.test(m[5]) ? 'cm' : 'in',
  }));
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.006;

const sizeKey = (label: string) => { const { system, size, length, second } = readSize(label); return `${system}|${size}|${length}|${second}`; };
export const sameSize = (a: string, b: string): boolean => sizeKey(a) === sizeKey(b);

function fieldOf(name: string, value: number | string, category: string): string | null {
  const key = letters(name);
  if (key === 'hem' && typeof value === 'string' && !/\d/.test(value)) return 'hemType';
  const fact = FACT_NAMES.get(key);
  if (fact) return fact;
  const own = [name, name.charAt(0).toLowerCase() + name.slice(1)].find((k) => categoryField(category, k));
  return own ?? readLabel(name)?.field ?? null;
}

function measurement(c: Claim, field: string, label: string, loop: boolean): Checked {
  const typed = typeof c.value === 'number' ? { value: c.value, unit: null } : parseLength(c.value);
  const said = `${typeof c.value === 'number' ? c.value : c.value.slice(0, 40)}${c.unit ? ` ${c.unit}` : ''}`;
  const no = (why: string): Checked => ({ label, value: said, why });
  if (/\bto fit\b|\bfits (a )?(chest|waist)\b|\bbody (measurements?|size|chest|waist)\b|\byour (chest|waist|body)\b/i.test(c.quote)) return no('This is from a body size chart, not from the garment.');
  if (!typed || !Number.isFinite(typed.value) || typed.value <= 0) return no('This is not one clear number.');
  if (typed.unit && c.unit && typed.unit !== c.unit) return no('The answer names two units for this number.');
  const unit = c.unit ?? typed.unit;
  if (!unit) return no('It does not say cm or inches.');
  if (!c.size) return no('It does not say which size this is.');
  if (loop && /circumference|all (the way )?a?round/i.test(`${c.quote} ${c.field}`)) return no('This is the number all the way around. Forma compares flat widths, so check how the shop measured it.');
  const odd = implausible(field, typed.value, unit, loop);
  if (odd) return no(odd);
  const printed = numbersIn(c.quote).filter((n) => near(n.value, typed.value));
  if (printed.length && printed.every((n) => n.unit && n.unit !== unit)) return no('The quote gives this number in another unit.');
  return { fact: { field, label, size: c.size, value: `${tidy(typed.value)} ${unit}`, cm: tidy(toCm(typed.value, unit)), originalValue: tidy(typed.value), originalUnit: unit, doubt: printed.length ? null : 'The quote does not show this number, so it could not be checked.' } };
}

const stockIn = (text: string): string | null => (/out of stock|sold ?out|unavailable|not available|no longer|^(no|false|out)$/i.test(text.trim()) ? 'Out of stock' : /in ?stock|available|^(yes|true)$/i.test(text.trim()) ? 'In stock' : null);
const SIGNS: [RegExp, string[]][] = [[/€/, ['EUR']], [/£/, ['GBP']], [/¥/, ['JPY', 'CNY']], [/\$/, ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'MXN']]];
const currencies = new Set(Intl.supportedValuesOf('currency'));

function other(c: Claim, field: string, label: string): Checked {
  const text = String(c.value).trim();
  const no = (why: string): Checked => ({ label, value: text.slice(0, 120), why });
  const yes = (value: string, shown: boolean): Checked => ({ fact: { field, label, size: c.size, value, cm: null, originalValue: null, originalUnit: null, doubt: shown ? null : NO_QUOTE } });
  if (field === 'price') {
    const amount = typeof c.value === 'number' ? c.value : numbersIn(text)[0]?.value;
    if (!amount || !Number.isFinite(amount) || amount <= 0 || amount >= 100_000) return no('This is not a believable price.');
    const currency = c.currency?.toUpperCase() ?? '';
    if (!currencies.has(currency)) return no('It does not name a real currency.');
    if (SIGNS.some(([sign, fits]) => sign.test(c.quote) && !fits.includes(currency))) return no('The quote shows another currency.');
    return yes(`${amount.toFixed(2)} ${currency}`, numbersIn(c.quote).some((n) => near(n.value, amount)));
  }
  if (typeof c.value === 'number') return no('A number does not answer this.');
  if (field === 'availability') {
    const stock = stockIn(text);
    return stock ? yes(stock, /stock|sold|available/i.test(c.quote) && (stockIn(c.quote) ?? stock) === stock) : no('It does not say whether it is in stock.');
  }
  if (field === 'hemType') {
    const shape = /curv|round|scoop/i.test(text) ? 'Curved' : /split|vent/i.test(text) ? 'Split' : /straight|flat/i.test(text) ? 'Straight' : null;
    return shape ? yes(shape, /hem|bottom|curv|round|straight|split|vent|scoop/i.test(c.quote)) : no('It does not name a hem shape.');
  }
  if (field === 'styleCode') return letters(text).length >= 3 && text.length <= 60 ? yes(text, letters(c.quote).includes(letters(text))) : no('This is not a style code.');
  const shares = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => Number(m[1]!.replace(',', '.')));
  if (!/\p{L}{3}/u.test(text) || shares.some((s) => s > 100)) return no('This is not a fabric.');
  const quote = c.quote.toLowerCase();
  return yes(text, shares.every((s) => numbersIn(quote).some((n) => near(n.value, s))) && (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).every((w) => quote.includes(w)));
}

/** Checks one claim against the product it is about: the field, the size, the unit, the range and the quote. */
export function checkFact(c: Claim, product: AnswerProduct): Checked {
  const name = c.field || 'Fact';
  const value = String(c.value).slice(0, 120);
  if (/\bbody\b(?! (length|width))/i.test(c.field)) return { label: name, value, why: 'This is about a body, not about the garment.' };
  const field = fieldOf(c.field, c.value, product.category);
  const known = field ? categoryField(product.category, field) : undefined;
  const label = field ? (FACT_LABELS[field] ?? known?.label) : undefined;
  if (!field || !label) return { label: name, value, why: 'Forma has no place for this on this kind of garment.' };

  const size = c.size ? product.sizes.find((s) => sameSize(s, c.size!)) : undefined;
  if (c.size && !size && product.sizes.length) return { label, value, why: `The shop does not list size ${c.size}.` };
  const named = { ...c, size: size ?? c.size };
  const result = known && !FACT_LABELS[field] ? measurement(named, field, label, known.loop ?? false) : other(named, field, label);
  const full = named.size ? `${label}, size ${named.size}` : label;
  if (!('fact' in result)) return { ...result, label: full };
  const fact = { ...result.fact, label: full };
  if (c.size && !size) fact.doubt ??= 'Forma does not know the sizes of this product, so the size could not be checked.';
  const held = fact.cm === null ? undefined : product.measurements?.find((m) => m.field === field && sameSize(m.size, fact.size!));
  if (held && Math.abs(held.cm - fact.cm!) <= 0.5) return { label: full, value: fact.value, why: 'Forma already has this number.' };
  if (held) fact.doubt ??= `Forma already has ${formatNumber(held.cm, fact.originalUnit!)} ${fact.originalUnit} for this. Check the product page.`;
  return { fact };
}
