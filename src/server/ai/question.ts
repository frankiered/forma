import { BODY_WORD, withoutPersonal } from '../search/personal';
import { cleanText } from './text';

const MINE = /\b(my|mine|myself|our|ours)\b/i;
const ME = /\b(i|me|we)\b/i;
const PRIVATE = new RegExp(`\\p{N}|\\b(${BODY_WORD}|body|build|belly|muscular|broad|narrow|slim|size|fits?|own|owns|owned|wear|wears|wore|worn|bought|wardrobe|closet|photos?|pictures?|selfies?|notes?|account|address|live|lives|e-?mail|named?|called|born|old|age)\\b`, 'iu');
const SPELLED = /\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)[\s-]+(?:cms?|cent|inch|foot|feet|ft|pound|lbs?|kilo|kgs?|stone)/i;
const WEARER = /\b(he|him|his|she|her|man|guy|person|husband|wife|boyfriend|girlfriend|son|father|brother|friend|belly|muscular|overweight|skinny|heavyset)\b/i;
const PLACE = /\b\d{1,6}\s+(?:\w{1,30}\s+){1,3}(?:street|st|avenue|ave|road|rd|lane|ln|drive|boulevard|blvd|court|way)\b/i;
const aboutAPerson = (sentence: string): boolean => {
  const s = sentence.replace(/\b(tell|show|give|find|help|let) me\b/gi, '').replace(/\bI (want|need|would like|'d like) to (know|see|find)\b/gi, '');
  return MINE.test(s) || WEARER.test(s) || (ME.test(s) && PRIVATE.test(s)) || SPELLED.test(s) || PLACE.test(s);
};

const bare = (token: string): string => token.replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, '');
const MONEY = /^(?:[$€£]\d[\d.,]*|\d[\d.,]*(?:€|usd|eur|gbp))$/i;

/**
 * The question without anything that could describe or identify a person. A number stays only when it is a price, a percentage,
 * or printed in the product's own public text. It would rather lose a sentence than pass on a measurement.
 */
export function publicQuestion(question: string, publicText: string[]): { text: string; removed: boolean } {
  const whole = cleanText(question.normalize('NFKC'), 1000, { lines: true });
  const known = new Set(publicText.flatMap((t) => t.split(/\s+/)).map((t) => bare(t).toLowerCase()).filter((t) => /\d/.test(t) && /\p{L}/u.test(t)));
  let removed = false;
  const kept = whole.split(/(?<=[.!?;])\s+|\n+/).filter(Boolean).flatMap((sentence) => {
    if (aboutAPerson(sentence)) {
      removed = true;
      return [];
    }
    const links = sentence.replace(/\b(?:https?:\/\/|www\.)\S+/gi, '');
    const safe = withoutPersonal(links);
    const words = safe.text.split(/\s+/).filter(Boolean);
    const left = words.filter((word, i) => {
      const token = bare(word);
      if (!/\p{N}/u.test(token)) return token.length < 40;
      if (MONEY.test(token) || /^\d{1,3}(?:\.\d+)?%$/.test(token) || known.has(token.toLowerCase())) return true;
      return /^\d{1,3}$/.test(token) && /^sizes?$/i.test(words[i - 1] ?? '') && publicText.includes(token);
    });
    if (links !== sentence || safe.removed.length || left.length < words.length) removed = true;
    return left.length ? [left.join(' ')] : [];
  });
  return { text: kept.join(' '), removed };
}
