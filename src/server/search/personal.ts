export const BODY_WORD = 'chest|waist|hips?|seat|shoulders?|biceps?|arms?|neck|height|tall|weight|weigh|inseam|body ?fat';
const UNIT = `(?:cms?\\b|mm\\b|centimet(?:er|re)s?|met(?:er|re)s?\\b|in(?:ch(?:es)?)?\\b|"|”|″|lbs?\\b|pounds?|kgs?\\b|kilos?\\b|kilograms?|stones?\\b|ft|feet|'|’)`;
const LINK = '(?:is|are|of|measures?|about|around|=|:)';

const EMAIL = /[^\s@<>()]{1,64}@[^\s@<>()]{1,200}/g;
const PHONE = /(?<![\d.])\+?\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]\d{3}[\s.-]?\d{2,4}(?!\d)/g;
const NUMBERS = new RegExp(
  `(?:\\b(?:${BODY_WORD})\\s*(?:${LINK}\\s*){0,2})?\\b\\d+(?:[.,]\\d+)?\\s*${UNIT}(?:\\s*\\d+(?:\\.\\d+)?\\s*(?:in\\b|"|”)?)?(?:\\s*(?:${BODY_WORD})\\b)?` +
  `|\\b(?:${BODY_WORD})\\s*(?:${LINK}\\s*){0,2}\\d+(?:[.,]\\d+)?|\\b\\d[.,]\\d+\\s?m\\b|\\b\\d{2}\\s?x\\s?\\d{2}\\b|\\b\\d{2}[RSL]\\b`, 'gi');

/** Takes out what could describe or identify a person: measurements, an email address, a phone number. */
export function withoutPersonal(input: string): { text: string; removed: string[] } {
  const removed: string[] = [];
  let text = input;
  for (const pattern of [EMAIL, PHONE, NUMBERS]) {
    text = text.replace(pattern, (found) => {
      removed.push(found.trim());
      return ' ';
    });
  }
  return removed.length ? { text: text.replace(/\s+/g, ' ').trim(), removed } : { text: input, removed };
}
