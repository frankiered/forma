import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { Cut, HemType } from '@/engine/types';

/** Plain text from anything a page supplied. Markup and control characters are dropped. */
const tidy = (text: string) => text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim();
export function plain(value: unknown, max = 200): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  // A line break or a new list item separates words, which the text of the markup alone would join.
  // Most values are plain words already, and a list holds thousands of them.
  if (!/[<&]/.test(String(value))) return tidy(String(value)).slice(0, max);
  const spaced = String(value).replace(/<\/?(?:br|p|li|ul|ol|div|tr|td|th|dt|dd|h[1-6]|section)\b/gi, ' $&');
  const text = cheerio.load(`<main>${spaced}</main>`)('main').first().text();
  return tidy(text).slice(0, max);
}

export const titleCase = (s: string): string => s.toLowerCase().replace(/(^|[\s/-])\p{L}/gu, (c) => c.toUpperCase());

/** The words around a match, kept as evidence. */
export function excerptOf(text: string, pattern: RegExp): string {
  const m = pattern.exec(text);
  if (!m) return '';
  const start = Math.max(0, m.index - 50);
  return `${start ? '…' : ''}${text.slice(start, m.index + m[0].length + 50).trim()}…`.replace(/\s+/g, ' ').slice(0, 220);
}

export const HEMS: [HemType, RegExp][] = [
  ['curved', /\b(curved|scoop(ed)?|rounded|shirttail)[ -](hem|bottom)/i],
  ['straight', /\b(straight|flat)[ -](hem|bottom)/i],
  ['split', /\b(split[ -]hem|side (slits?|vents?|splits?))/i],
];
/** Only a clear statement counts. Two different statements cancel out. */
export function hemFrom(text: string): HemType {
  const found = HEMS.filter(([, re]) => re.test(text));
  return found.length === 1 ? found[0]![0] : 'unknown';
}

/** No shoulder seam where a tape expects one, or no sleeve. How wide or short a piece is cut is read in `src/sizing/words.ts`. */
export const UNUSUAL_CUT = /\b(raglan|drop(ped)?[ -]shoulders?|dolman|batwing|sleeveless|tank( top)?|muscle tee)\b/i;
export const cutFrom = (text: string): Cut => (UNUSUAL_CUT.test(text) ? 'unusual' : 'standard');

/** Words that may stand between the percentage and the fiber. A fixed list, because "100% of our cotton is organic" is not a fabric. */
const KIND = 'organic|pima|supima|combed|carded|recycled|mercerised|mercerized|merino|virgin|baby|extrafine|superfine|fine|egyptian|giza|sea island|peruvian|turkish|american|usa|upland|japanese|italian|european|irish|belgian|french|regenerated|regenerative|regenerativ|ring-?spun|ring spun|compact|long[- ]staple|extra[- ]long[- ]staple|slub|brushed|heavyweight|lightweight|premium|pure|natural|(?:[a-z]{2,6}-)?certified|responsible|mulberry|tencel™?|lenzing™?|ecovero™?|micro|stretch|deadstock';
const FIBRE = `(?:(?:${KIND})[ ]){0,4}(?:cotton|elastane|elastan|spandex|lycra|elastomultiester|polyester|modal|viscose|lyocell|tencel|linen|flax|wool|silk|polyamide|nylon|hemp|cashmere|rayon|alpaca|acrylic|mohair|angora|cupro|acetate|triacetate|ramie|bamboo|camel hair|yak|polyurethane|metallic fib(?:er|re))`;
const SHARE = `\\d{1,3}(?:\\.\\d{1,2})?\\s?%\\s?${FIBRE}\\b[®™]?`;
export const COMPOSITION = new RegExp(`${SHARE}(?:[\\s,/&+;]{1,6}(?:and\\s)?\\s?${SHARE}){0,9}`, 'i');
/** The first fabric that adds up to 100, give or take rounding. Part of a fabric would pass for all of it, so it is left out. */
export function compositionFrom(text: string): string {
  const full = (n: number) => n >= 97 && n <= 103;
  for (const [found] of text.matchAll(new RegExp(COMPOSITION, 'gi'))) {
    const shares = [...found.matchAll(new RegExp(SHARE, 'gi'))];
    const upTo = shares.map((_, i) => shares.slice(0, i + 1).reduce((sum, m) => sum + Number.parseFloat(m[0]), 0));
    const end = full(upTo.at(-1)!) ? shares.length - 1 : upTo.findIndex(full);
    if (end >= 0) return found.slice(0, shares[end]!.index + shares[end]![0].length).replace(/\s+/g, ' ');
  }
  return '';
}

/** A barcode whose check digit is right, or nothing. */
export function gtinFrom(value: unknown): string | undefined {
  const code = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!/^(\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return undefined;
  const sum = [...code].reverse().slice(1).reduce((total, d, i) => total + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(code.at(-1)) ? code : undefined;
}

// In order, because names overlap: a "shirt jacket" is a jacket, a "knit polo" is a polo, a "denim jacket" is not a pair of jeans.
const KINDS: [CategoryId, RegExp][] = [
  ['jacket', /\b(jackets?|blazers?|(over|pea|top|rain|trench|car|sport|great)?coats?|bombers?|parkas?|puffers?|anoraks?|windbreakers?|gilets?|truckers?|shackets?)\b/i],
  ['polo', /\bpolos?\b/i], ['jeans', /\bjeans?\b|\bdenim (pants?|trousers?)\b/i], ['shorts', /\b(shorts|trunks|jorts)\b|\bshort\b(?![ -]sleeve)/i],
  ['trousers', /\b(trousers?|pants?|chinos?|slacks|(sweat|track)pants?|joggers?|khakis|cargos|corduroys)\b/i], ['tshirt', /\bt[- ]?shirts?\b|\btees?\b/i],
  ['knitwear', /\b(sweaters?|jumpers?|cardigans?|knits?|knitwear|hood(y|ies?)|sweatshirts?|pullovers?|turtlenecks?|roll[- ]?necks?|(quarter|half|full)[- ]zips?)\b/i],
  ['shirt', /\b(over)?shirts?\b|\bflannels?\b|\bbutton[- ]?(downs?|ups?)\b/i],
];
/** The garment somebody asks for. */
export const garmentIn = (text: string): CategoryId | null => KINDS.find(([, re]) => re.test(text))?.[0] ?? null;
/** Things that lie in a list of clothes and are none of the garments here. */
export const NOT_A_GARMENT = /\b(belts?|socks?|hats?|caps?|beanies?|scar(f|ves)|gloves?|ties?|boxers?|briefs?|underwear|wallets?|bags?|totes?|shoes?|boots?|sneakers?|loafers?|sandals?|gift cards?|sunglasses|watch(es)?|candles?|robes?|pyjamas?|pajamas?|bracelets?|rings?|necklaces?|suspenders|handkerchiefs?|pocket squares?)\b/i;
/** Words that name an accessory and here describe a garment. */
const ONLY_SOUNDS_LIKE = /\b(tie[- ]?dyed?|boot[- ]?cut|cap[- ]sleeves?|black watch|ring[- ]?spun)\b/gi;
const lastOf = (text: string, re: RegExp): number => Math.max(-1, ...[...text.matchAll(new RegExp(re.source, 'gi'))].map((m) => m.index));
/** What the name of a product says it is. The last thing named counts, so a "Ribbed Knit Beanie" is a hat and a "Wool Coat with Belt" is a coat. */
export function categoryFrom(title: string): CategoryId | null {
  const kind = garmentIn(title);
  const name = title.replace(ONLY_SOUNDS_LIKE, ' ').split(/\s(?:with|for|in|and)\s/i)[0]!;
  return kind && lastOf(name, NOT_A_GARMENT) > Math.max(...KINDS.map(([, re]) => lastOf(name, re))) ? null : kind;
}

/** The country in an address such as /us/en, /en/us, /en-gb or /it_IT. "en" is a language, never a country. */
export function countryFrom(url: string): string {
  const { pathname } = new URL(url);
  const joined = /^\/[a-z]{2}[-_]([a-z]{2})(?:\/|$)/i.exec(pathname)?.[1];
  const parts = /^\/([a-z]{2})(?:\/([a-z]{2}))?(?:\/|$)/.exec(pathname);
  return (joined ?? (parts?.[1] === 'en' ? parts[2] : parts?.[1]) ?? '').toUpperCase();
}
