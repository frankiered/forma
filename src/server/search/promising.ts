import { categoryFrom } from '../import/facts';
import type { Candidate } from './providers';
import { colourMatches, coloursIn, type ShoppingQuery } from './query';

/** The last two parts of an address often say more than the name: `/tees/clive-3323-tee-navy`. */
function slug(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname).split('/').filter(Boolean).slice(-2).join(' ').replace(/[-_.+]+/g, ' ');
  } catch {
    return '';
  }
}

/**
 * Puts the links that fit the request first, because only a few pages can be read from each store. A link that names another kind of
 * garment is left out. This judges names only. Whether a piece really matches is decided on its own page.
 */
export function promising<T extends Candidate>(candidates: T[], q: ShoppingQuery): T[] {
  const has = (text: string, word: string) => text.includes(word.toLowerCase());
  const scored = candidates.flatMap((c) => {
    const text = `${c.title} ${slug(c.url)}`.toLowerCase();
    const kind = categoryFrom(c.title) ?? categoryFrom(slug(c.url));
    if (kind && kind !== q.category) return [];
    const named = coloursIn(text);
    let score = 0;
    if (q.colours.length) score += q.colours.some((w) => colourMatches(w, text)) ? 4 : named.length ? -2 : 0;
    for (const fibre of q.composition) if (has(text, fibre)) score += 4;
    for (const word of q.terms) if (has(text, word)) score += 2;
    for (const word of q.fitWords) if (has(text, word)) score += 1;
    return [{ c, score }];
  });
  return scored.sort((a, b) => b.score - a.score).map((x) => x.c);
}
