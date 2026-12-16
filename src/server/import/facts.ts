import * as cheerio from 'cheerio';
import type { CategoryId } from '@/domain/categories';
import type { Cut, HemType } from '@/engine/types';

/** Plain text from anything a page supplied. Markup and control characters are dropped. */
export function plain(value: unknown, max = 200): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const text = cheerio.load(`<div>${String(value)}</div>`)('div').first().text();
  return text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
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

export const UNUSUAL_CUT = /\b(raglan|drop(ped)?[ -]shoulders?|oversized|boxy|cropped|long[ -]sleeved?|l\/s|sleeveless|tank|muscle tee)\b/i;
export const cutFrom = (text: string): Cut => (UNUSUAL_CUT.test(text) ? 'unusual' : 'standard');

const FIBRE = '(?:organic |pima |supima |combed |recycled |mercerised |mercerized |merino |virgin |baby |extrafine |egyptian |regenerated )*(?:cotton|elastane|elastan|spandex|lycra|elastomultiester|polyester|modal|viscose|lyocell|tencel|linen|flax|wool|silk|polyamide|nylon|hemp|cashmere|rayon|alpaca|acrylic|mohair|angora|cupro|acetate|triacetate|ramie|bamboo|camel hair|yak|polyurethane|metallic fib(?:er|re))';
export const COMPOSITION = new RegExp(`\\d{1,3}(?:\\.\\d)?\\s?%\\s${FIBRE}(?:\\s*(?:,|/|and|&|\\s)\\s*\\d{1,3}(?:\\.\\d)?\\s?%\\s${FIBRE})*`, 'i');
/** The first fabric that adds up to 100, give or take rounding. Part of a fabric would pass for all of it, so it is left out. */
export function compositionFrom(text: string): string {
  for (const [found] of text.matchAll(new RegExp(COMPOSITION, 'gi'))) {
    const total = [...found.matchAll(/(\d{1,3}(?:\.\d)?)\s?%/g)].reduce((sum, m) => sum + Number(m[1]), 0);
    if (total >= 97 && total <= 103) return found.replace(/\s+/g, ' ');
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

const KINDS: [CategoryId, RegExp][] = [
  ['polo', /\bpolos?\b/i], ['jeans', /\bjeans?\b|\bdenim pant/i], ['shorts', /\bshorts\b|\bshort\b(?![ -]sleeve)/i], ['trousers', /\b(trousers?|pants?|chinos?)\b/i],
  ['tshirt', /\bt-?shirts?\b|\btees?\b/i], ['jacket', /\b(jacket|blazer|coat|bomber)\b/i], ['knitwear', /\b(sweater|jumper|cardigan|knit)\b/i], ['shirt', /\bshirts?\b/i],
];
export const categoryFrom = (title: string): CategoryId | null => KINDS.find(([, re]) => re.test(title))?.[0] ?? null;

export const countryFrom = (url: string): string => /^\/([a-z]{2})(\/|$)/.exec(new URL(url).pathname)?.[1]?.toUpperCase() ?? '';
