import type { Output } from '@/contract/v1';
import { feel } from '@/domain/words';
import { REGIONS, type Region, type RegionRatings } from '@/engine/types';

const closed = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** The advice and its reason. The API may repeat its headline inside the sentence, so it is said once. */
export function verdictParts(headline: string, sentence: string): [string, string] {
  const [first, rest] = [headline.trim().replace(/\.$/, ''), sentence.trim()];
  const twice = rest.toLowerCase().startsWith(first.toLowerCase());
  return [first && closed(first), twice ? rest.slice(first.length).replace(/^[.\s]+/, '') : rest];
}
export const verdictLine = (headline: string, sentence: string): string => verdictParts(headline, sentence).filter(Boolean).join(' ');

/** A catalog has room for one short line. The piece's own page has the rest. */
export function catalogLine(item: { size: string; sentence: string; product: { headline: string; closestSize: string | null } }): string {
  const { headline, closestSize } = item.product;
  return !closestSize || closestSize === item.size ? closed(headline) : /^[^.]+(\.\d+[^.]*)*\./.exec(item.sentence)?.[0] ?? item.sentence;
}

/** Short advice is set large. Long advice steps down so it still reads as one thought. */
export const verdictSize = (text: string): 'large' | 'medium' | 'small' => (text.length <= 84 ? 'large' : text.length <= 140 ? 'medium' : 'small');

type Verdict = Output<'GET /products'>['items'][number]['verdict'];
/** Olive says a size works, ochre asks for care. The words carry the meaning. */
export const TONE: Record<Verdict, string> = { strong: 'works', try_first: 'care', skip: 'care', insufficient: 'soft' };

const SIZES: Record<string, string> = { XXS: 'Extra extra small', XS: 'Extra small', S: 'Small', M: 'Medium', L: 'Large', XL: 'Extra large', XXL: 'Extra extra large' };
export function sizeWord(size: string): string {
  const [letters = '', ...cut] = size.trim().split(/\s+/);
  const word = SIZES[letters.toUpperCase()];
  return word ? [word, ...cut.map((c) => c.toLowerCase())].join(' ') : `Size ${size}`;
}
/** The same inside a sentence. Letters that are not words stay as the shop writes them. */
export const inSentence = (size: string): string => `${sizeWord(size)[0]!.toLowerCase()}${sizeWord(size).slice(1)}`;

const PART: Record<Region, string> = {
  shoulders: 'shoulder line', upperBack: 'upper back', chest: 'chest', waist: 'waist', hemWidth: 'hem', biceps: 'upper arm', opening: 'sleeve opening', sleeveLength: 'sleeve', bodyLength: 'body', collar: 'collar',
};
/** How a piece you own feels, the worst part first. */
export function feltLine(ratings: RegionRatings): string {
  const rated = REGIONS.filter((r) => ratings[r] !== undefined);
  const off = rated.filter((r) => ratings[r]).sort((a, b) => Math.abs(ratings[b]!) - Math.abs(ratings[a]!));
  if (!rated.length) return 'You have not said yet how this one feels.';
  if (!off.length) return 'Everything you rated feels just right.';
  const parts = off.slice(0, 3).map((r, i) => `the ${PART[r]} ${i ? '' : 'is '}${feel(r, ratings[r]!).toLowerCase()}`);
  const line = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!;
  const more = off.length - 3;
  const rest = more > 0 ? ` ${more === 1 ? 'One more part is' : `${more} more parts are`} off.` : rated.length > off.length ? ' The rest feels just right.' : '';
  return `${line[0]!.toUpperCase()}${line.slice(1)}.${rest}`;
}
