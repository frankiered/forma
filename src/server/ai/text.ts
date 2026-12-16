/**
 * Makes untrusted text plain: no markup, no fences, no hidden or direction-changing characters.
 * Only simple patterns, because a hostile answer can be 60,000 characters long.
 */
export function cleanText(input: unknown, max: number, { lines = false } = {}): string {
  if (typeof input !== 'string') return '';
  const open = input.replace(/<[^<>]*>/g, ' ').replace(/[<>`]/g, '').replace(/\r\n?|[\u2028\u2029]/g, '\n');
  const line = (s: string) => s.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, (c) => (c === '\t' || c === '\n' ? ' ' : '')).replace(/\s+/g, ' ').trim();
  const text = lines ? open.split('\n').map(line).join('\n').replace(/\n{3,}/g, '\n\n').trim() : line(open);
  return text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trim();
}

/** Letters and digits only, for comparing names that shops write in different ways. */
export const letters = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
