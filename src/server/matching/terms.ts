import { cleanText } from '../ai/text';
import { withoutPersonal } from '../search/personal';
import { styleKey } from './names';
import type { Listing } from './same';

const words = (s: string, max: number): string => withoutPersonal(cleanText(s, max)).text.replace(/\b(?:site|inurl|intitle|filetype)\s*:\s*\S+/gi, ' ').replace(/[^\p{L}\p{N}&'./ -]/gu, ' ').replace(/\b(?:AND|OR|NOT)\b|(?<!\S)-+/g, ' ').replace(/\s+/g, ' ').trim();
const one = (list: (string | undefined)[]): string => { const kinds = [...new Set(list.map((x) => words(x ?? '', 40)))]; return kinds.length === 1 ? kinds[0]! : ''; };

/**
 * Words for finding the same style at another shop. With a style code they are exact. Without one they only find candidates.
 * They come from the public page. A size is never in them.
 */
export function searchTermsFor({ brand, styleCode, title, variants }: Pick<Listing, 'brand' | 'styleCode' | 'title' | 'variants'>): { text: string; exact: boolean } {
  const name = words(brand, 60);
  const exact = styleKey(styleCode) !== null;
  const rest = words(title, 80);
  const own = rest.toLowerCase().startsWith(name.toLowerCase()) ? rest.slice(name.length).trim() : rest;
  const parts = exact ? [name, words(styleCode!, 60), one(variants.map((v) => v.colourCode))] : [name, own, one(variants.map((v) => v.colour))];
  return { text: parts.filter(Boolean).join(' ').slice(0, 120).trim(), exact };
}
