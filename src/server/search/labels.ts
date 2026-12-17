import type { CategoryId } from '@/domain/categories';
import { BODY_WORD } from './personal';

/**
 * Sizes that are written as plain numbers: 33 or 32x30 for pants, 40R for a blazer, 15.5 for a shirt. They are labels of the garment that was
 * asked for, and they are read before numbers about a person are taken out. Like every size they stay here and are only used to filter.
 */
const BEFORE = String.raw`(?<![\p{L}\p{N}.,$€£%/’'-]|\b(?:us|uk|eu|it|fr|jp)\s?)(?:sizes?\s+)?`;
const OTHER = String.raw`(?:cms?|mm|%|lbs?|kgs?|oz|usd|eur|gbp|dollars?|euros?|pounds?|bucks|years?|yrs?|ft|feet|packs?|pieces?)(?!\p{L})`;
const AFTER = String.raw`(?![\p{L}\p{N}%/]|[.,]\p{N}|-\p{N}|\s*${OTHER})`;
/** With inches behind it, a number for a jacket or a shirt is a chest or a neck, not a label. */
const NO_INCHES = String.raw`(?!\s*(?:["”″]|inch(?:es)?\b|in\b(?=\s*(?:$|[.,;]|${BODY_WORD}))))`;
const CUT = String.raw`(?:\s?(?<length>[rslt]|regular|short|long|tall)(?!\p{L}|\s*(?:sleeves?|fit)\b))?`;
const WAIST = String.raw`(?<size>2[4-9]|[3-5]\d|60)`;
const INSEAM = String.raw`(?:2[6-9]|3[0-8])`;
const INCHES = String.raw`(?:\s*(?:["”″]|in(?:ch(?:es)?)?\b))?`;
const read = (pattern: string) => new RegExp(pattern, 'iu');

const LEGS = [
  read(String.raw`${BEFORE}(?:waist\s+)?w?\s?${WAIST}\s?w?\s*(?:[x×/]\s*l?|l)\s?(?<second>${INSEAM})\s?l?${AFTER}`),
  read(String.raw`${BEFORE}(?:waist\s+(?:size\s+)?|w\s?)?${WAIST}(?:\s?w(?!\p{L}))?(?:${INCHES}\s*waist\b)?(?:\s*(?:and|with|by|,)?\s*(?:an?\s+)?(?:inseam\s+(?<inseam>${INSEAM})|(?<second>${INSEAM})${INCHES}\s*inseam\b))?${CUT}${AFTER}`),
];
const PATTERNS: Partial<Record<CategoryId, RegExp[]>> = {
  trousers: LEGS, jeans: LEGS, shorts: LEGS,
  // "40s jacket" is a decade.
  jacket: [read(String.raw`${BEFORE}(?!(?:40|50)s\s+\p{L})(?<size>3[2-9]|4\d|5[0-8])${CUT}${AFTER}${NO_INCHES}`)],
  shirt: [read(String.raw`${BEFORE}(?:(?:neck|collar)\s+)?(?<size>1[3-9](?:\.5|\s1/2)?|20|3[5-9]|4[0-8])(?:\s*[x×/]\s*(?<second>3[0-8]))?(?:\s*(?:neck|collar)\b)?${AFTER}${NO_INCHES}`)],
};
export const labelPatterns = (garment: CategoryId | null): RegExp[] => (garment && PATTERNS[garment]) || [];
