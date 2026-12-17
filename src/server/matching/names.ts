import { lengthName, readSize } from '../search/size';

const plainLetters = (s: string | undefined, max = 120): string => (s ?? '').slice(0, max).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ');
export const brandKey = (brand: string): string => plainLetters(brand).replace(/[^\p{L}\p{N}]/gu, '');
/** A manufacturer's style code. Short codes and plain words are on too many garments to prove anything. */
export const styleKey = (code: string | undefined): string | null => {
  const key = plainLetters(code, 60).replace(/[^a-z0-9]/g, '').toUpperCase();
  return key.length >= 4 && /\d/.test(key) ? key : null;
};
export const codeKey = (code: string | undefined): string | null => plainLetters(code, 40).replace(/[^a-z0-9]/g, '') || null;

const VAGUE = new Set('blue green brown red grey gray beige pink purple yellow orange multi multicolor multicolour multicolored assorted various mixed print printed pattern patterned stripe striped stripes check checked dark light bright pale deep mid medium soft neutral natural color colour other default none na'.split(' '));
/** A color name that can only mean one thing on a garment. "Navy" is one. "Blue" and "Light Blue" are not. */
export const colourKey = (name: string): string | null => {
  const words = plainLetters(name, 60).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.length && !words.every((w) => VAGUE.has(w)) ? words.join(' ') : null;
};

/**
 * A worldwide barcode in 14 digits, or null. Numbers that shops print for themselves are not worldwide:
 * GS1 keeps 020 to 029, 040 to 049 and 200 to 299 for that, and short codes that start with 0 or 2.
 */
export function gtinKey(raw: string | undefined): string | null {
  const digits = (raw ?? '').trim();
  if (!/^(\d{8}|\d{12,14})$/.test(digits) || /^0+$/.test(digits) || (digits.length === 8 && /^[02]/.test(digits))) return null;
  const full = digits.padStart(14, '0');
  const sum = [...full.slice(0, 13)].reduce((total, d, i) => total + Number(d) * (i % 2 ? 1 : 3), 0);
  if ((10 - (sum % 10)) % 10 !== Number(full[13])) return null;
  return /^(02|04|2)/.test(full.slice(1)) ? null : full;
}

export interface SizeFacts { key: string; system: string; length: string }
/** M, M Regular and M Short come out as three sizes. */
export function sizeFacts(size: string, length?: string): SizeFacts | null {
  if (!size.trim()) return null;
  const r = readSize(size);
  const option = lengthName(length) ?? r.length ?? r.second ?? plainLetters(length, 20).trim();
  return { key: `${r.system ?? ''}|${r.size}|${option}`, system: r.system ?? (/^\d/.test(r.size) ? 'number' : 'letter'), length: option };
}

const FIBRES: [string, RegExp][] = [
  ['cotton', /cotton|pima/], ['elastane', /elastane|spandex|lycra/], ['lyocell', /lyocell|tencel/], ['polyamide', /polyamide|nylon/], ['viscose', /viscose|rayon/], ['cashmere', /cashmere/], ['wool', /wool|merino/], ['linen', /linen|flax/],
  ['polyester', /polyester/], ['silk', /silk/], ['modal', /modal/], ['hemp', /hemp/], ['acrylic', /acrylic/], ['alpaca', /alpaca/], ['mohair', /mohair/], ['cupro', /cupro/], ['leather', /leather|suede/],
];
/** Fibers with their share. Only the first part that adds up to 100, because the ribbing is often listed after the body. */
function fabric(text: string): Map<string, number | null> {
  const found = new Map<string, number | null>();
  let total = 0;
  for (const part of text.slice(0, 500).toLowerCase().split(/(?=\b\d{1,3}(?:\.\d+)?\s?%)/)) {
    const share = /^(\d{1,3}(?:\.\d+)?)\s?%/.exec(part);
    const name = FIBRES.find(([, re]) => re.test(part))?.[0];
    if (!name || total >= 99.5) continue;
    found.set(name, share ? (found.get(name) ?? 0) + Number(share[1]) : null);
    total += Number(share?.[1] ?? 0);
  }
  return found;
}
export function fabricsDiffer(a: string, b: string): boolean {
  const [x, y] = [fabric(a), fabric(b)];
  if (!x.size || !y.size) return false;
  const full = (f: Map<string, number | null>) => [...f.values()].every((v) => v !== null);
  if (!full(x) || !full(y)) return ![...x.keys()].some((k) => y.has(k));
  return x.size !== y.size || [...x].some(([k, share]) => Math.abs(share! - (y.get(k) ?? -99)) > 1);
}

/** "SS26" and "Spring/Summer 2026" are the same season. */
export const seasonKey = (season: string | undefined): string => {
  const s = plainLetters(season, 40);
  const half = /spring|summer|\bs\/?s\b|\bss\d/.test(s) ? 'S' : /fall|autumn|winter|\b[fa]\/?w\b|\b[fa]w\d/.test(s) ? 'F' : null;
  const year = /(?:20)?(\d{2})(?!\d)/.exec(s)?.[1];
  return half && year ? `${half}${year}` : s.replace(/[^a-z0-9]/g, '');
};

/** Two names with most of their words in common. Useful for showing things next to each other, never as proof. */
export function alike(a: string, b: string, brand: string): boolean {
  const own = new Set(plainLetters(brand).split(/[^\p{L}\p{N}]+/u));
  const words = (s: string) => new Set(plainLetters(s, 200).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !own.has(w)));
  const [x, y] = [words(a), words(b)];
  const both = [...x].filter((w) => y.has(w)).length;
  return both > 0 && both / (x.size + y.size - both) >= 0.6;
}
