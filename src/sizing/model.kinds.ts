import type { CategoryId } from '@/domain/categories';
import type { Factor } from './model.assumed';
import { onLegs, type Label } from './model.labels';
import type { FitSigns } from './types';

/**
 * What kind of shirt, jacket or trousers this is, beyond its cut. A coat is longer than a jacket and a long sleeve is not a short one,
 * and the name is the only place that says so. It moves the guesses and never a measurement.
 */
const COAT = /\b(?:(?:over|top|rain|great|pea)coats?|(?<!\b(?:chore|work|barn|shirt|field|deck)[ -])coats?|parkas?|trench|mac)\b/i;
const BLAZER = /\bblazers?\b|\bsports? ?(?:coat|jacket)s?\b|\b(?:suit|dinner|tuxedo|tailored|unstructured) jackets?\b|\btuxedo\b/i;
const LAYER = /\bover[ -]?shirts?\b|\bshackets?\b|\bshirt[ -]?jackets?\b/i;
const ELASTIC = /\bjoggers?\b|\bsweat(?:pants?|shorts?|trousers)\b|\bdraw(?:string|cord)s?\b|\belastic(?:ated)?\b|\bpull[ -]?on\b|\btrack ?(?:pants?|trousers|shorts?)\b|\blounge\b|\bp[ay]jama|\bswim\b/i;
const WIDE = /\bwide\b|\bbaggy\b|\bballoon\b|\bbarrel\b|\bflared?\b|\bboot-?cut\b|\bparachute\b/i;
const TAPERED = /\btaper(?:ed)?\b|\bcarrot\b/i;
const SHORT_SLEEVE = /\bshort[ -]?sleeves?d?\b|\bs\/s\b|\bss\b|\bcamp(?:[ -]collar)?\b|\bbowling\b|\bresort\b|\bcuban\b|\baloha\b|\bhawaiian\b/i;
const LONG_SLEEVE = /\blong[ -]?sleeves?d?\b|\bl\/s\b|\bls\b|\bthermal\b|\bsweatshirts?\b|\bhood(?:y|ie)s?\b/i;
const NO_SLEEVE = /\bvests?\b|\bgilets?\b|\bsleeveless\b|\btanks?\b|\bwaistcoats?\b/i;

const KNIT = /\bknit(?:ted)?\b|\bsweaters?\b|\bjumpers?\b|\bwool\b|\bcashmere\b|\bmerino\b|\brugby\b/i;

export type Sleeves = 'short' | 'long' | 'none' | 'unknown';
export function sleevesOf(category: CategoryId, words: string): Sleeves {
  if (NO_SLEEVE.test(words)) return 'none';
  if (LONG_SLEEVE.test(words)) return 'long';
  if (SHORT_SLEEVE.test(words)) return category === 'jacket' ? 'long' : 'short';
  // A knitted polo is as often one for the winter: of 92 measured polos without a word, 46 had long sleeves or nearly, and almost all of those were knits.
  if (category === 'polo' && KNIT.test(words)) return 'unknown';
  // Nobody says that a tee has short sleeves or that a shirt has long ones. Without a name there is nothing to go by.
  return category === 'tshirt' || category === 'polo' ? (words.trim() ? 'short' : 'unknown') : 'long';
}

/** Which kind of jacket it is, by its name. */
export const jacketKind = (category: string, title: string): 'blazer' | 'coat' | null => (category !== 'jacket' ? null : BLAZER.test(title) ? 'blazer' : COAT.test(title) ? 'coat' : null);
/** A cord or elastic at the waist, by its name. */
export const isDrawn = (category: string, title: string): boolean => onLegs(category) && ELASTIC.test(title);
export interface Kind { factors: Factor[]; sleeves: Sleeves }
export function kindOf(category: CategoryId, title: string, signs: FitSigns, sleeves?: Sleeves): Kind {
  const words = `${title} ${signs.heard.join(' ')}`;
  const factors: Factor[] = signs.fit === null ? ['unsaid'] : signs.fit === 'regular' ? [] : [signs.fit];
  if (signs.cropped) factors.push('cropped');
  // "Slim, so take a size up" is one fact, and the cut has it already.
  const narrow = signs.fit === 'slim' || signs.fit === 'skinny', wide = signs.fit === 'relaxed' || signs.fit === 'oversized';
  if (signs.advice === 1 && !narrow) factors.push('runsSmall');
  if (signs.advice === -1 && !wide) factors.push('runsLarge');
  if (onLegs(category)) {
    if (isDrawn(category, title)) factors.push('elastic');
    if (WIDE.test(words)) factors.push('wide');
    else if (TAPERED.test(words)) factors.push('tapered');
    return { factors, sleeves: 'none' };
  }
  const jacket = jacketKind(category, title);
  if (jacket) factors.push(jacket);
  if (category === 'shirt' && LAYER.test(title)) factors.push('layer');
  const worn = sleeves ?? sleevesOf(category, title);
  if (worn === 'long') factors.push('long');
  return { factors, sleeves: worn };
}
/** How the sizes are written can tell one cut from another: trousers in S, M and L mostly have a soft waistband. */
export function scaleFactor(category: CategoryId, label: Label | null): Factor | null {
  if (!label) return null;
  if (onLegs(category)) return label.scale === 'us' ? null : label.scale === 'eu' ? 'eu' : 'lettered';
  return label.scale === 'eu' || label.scale === 'us' || label.scale === 'neck' ? label.scale : null;
}
