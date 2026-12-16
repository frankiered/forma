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

const FIBRE = '(?:organic |pima |supima |combed |recycled |mercerised |mercerized |merino )*(?:cotton|elastane|spandex|lycra|polyester|modal|viscose|lyocell|tencel|linen|wool|silk|polyamide|nylon|hemp|cashmere|rayon)';
export const COMPOSITION = new RegExp(`\\d{1,3}(?:\\.\\d)?\\s?%\\s${FIBRE}(?:\\s*(?:,|/|and|&|\\s)\\s*\\d{1,3}(?:\\.\\d)?\\s?%\\s${FIBRE})*`, 'i');
export const compositionFrom = (text: string): string => COMPOSITION.exec(text)?.[0].replace(/\s+/g, ' ') ?? '';

const KINDS: [CategoryId, RegExp][] = [
  ['polo', /\bpolos?\b/i], ['jeans', /\bjeans?\b|\bdenim pant/i], ['shorts', /\bshorts\b|\bshort\b(?![ -]sleeve)/i], ['trousers', /\b(trousers?|pants?|chinos?)\b/i],
  ['tshirt', /\bt-?shirts?\b|\btees?\b/i], ['jacket', /\b(jacket|blazer|coat|bomber)\b/i], ['knitwear', /\b(sweater|jumper|cardigan|knit)\b/i], ['shirt', /\bshirts?\b/i],
];
export const categoryFrom = (title: string): CategoryId | null => KINDS.find(([, re]) => re.test(title))?.[0] ?? null;

export const countryFrom = (url: string): string => /^\/([a-z]{2})(\/|$)/.exec(new URL(url).pathname)?.[1]?.toUpperCase() ?? '';
