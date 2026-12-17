import type { CategoryId } from '@/domain/categories';
import type { ListedPiece } from '@/retailers/contract';
import { plain } from '@/server/import/facts';

/** One number that somebody took from one piece: the column it belongs to, and the number with its unit as it was written. */
export interface Taped { size: string; name: string; value: string }
export interface Tape {
  taped: Taped[];
  /** Named numbers without a unit. They are shown and never used. */
  bare: string[];
}

export const isLegs = (category: CategoryId | undefined): boolean => category === 'trousers' || category === 'jeans' || category === 'shorts';

// The seller's words for each column. `parseChart` knows the names on the left. A longer name stands before a shorter one that it contains.
const WHERE = '(?:\\s*\\([^()\\d]{1,45}\\))?';
const TO = '[\\s-]+to[\\s-]+(?:the[\\s-]+)?';
const PITS = `(?:arm)?pits?[\\s-]*(?:to|2)[\\s-]*(?:arm)?pits?|ptp|p2p`;
type Names = [name: string, words: string][];
const TOPS: Names = [
  ['Pit to pit', `(?:(?:chest|bust|width)\\s*)?\\(?(?:${PITS})\\b\\)?(?:\\s+(?:width|measurement))?`],
  ['Sleeve from neck', `neck(?:line)?${TO}(?:sleeve[\\s-]+)?cuffs?|cent(?:er|re)(?: back)?${TO}cuffs?|sleeves?(?:\\s+length)?\\s*\\((?:cent(?:er|re)|neck|collar)[^()\\d]{1,40}\\)`],
  ['Sleeve from shoulder', `shoulder(?:\\s+seam)?${TO}(?:cuffs?|sleeves?(?:\\s+end)?)|sleeves?[\\s-]+outseam|sleeves?(?:\\s+length)?\\s*\\(shoulder[^()\\d]{1,40}\\)`],
  ['Length', `(?:(?:from\\s+)?top\\s+of\\s+)?shoulders?(?:\\s+seam)?${TO}(?:bottom(?:\\s+hem)?|hem)|top${TO}bottom|(?:neck(?:line)?|collar)${TO}(?:bottom\\s+)?hem(?:\\s?line)?`],
  ['Back length', `(?:cent(?:er|re)[\\s-]+)?back[\\s-]+length${WHERE}|length\\s*\\((?:cent(?:er|re)\\s+)?back[^()\\d]{1,40}\\)`],
  ['Sleeve', `sleeves?(?:\\s+length)?${WHERE}`],
  ['Length', `(?:(?:front|total|body|shirt|garment|overall)\\s+)?length${WHERE}`],
  ['Shoulder', `shoulders?(?:${TO}shoulders?)?(?:\\s+width)?${WHERE}`],
  ['Chest', `chest(?:\\s+width)?${WHERE}`],
  ['Hem', '(?:(?:relaxed|bottom)\\s+)?hem(?:\\s+width)?'],
  ['Waist', 'waist'],
];
const LEGS: Names = [
  ['Front rise', 'front[\\s-]+rise'], ['Back rise', 'back[\\s-]+rise'], ['Rise', 'rise'],
  ['Inseam', `in[\\s-]?seam(?:\\s+length)?${WHERE}`], ['Outseam', `out[\\s-]?seam(?:\\s+length)?|(?:(?:total|overall|side)\\s+)?length`],
  ['Thigh', '(?:upper\\s+)?thighs?'], ['Knee', 'knees?'], ['Leg opening', `(?:leg|ankle|cuff|bottom)[\\s-]+opening${WHERE}|hems?(?:\\s+width)?`], ['Hip', 'hips?|seat'], ['Waist', `waist(?:band)?${WHERE}`],
];

/** "28 inches long" is said of the whole piece only where it is long enough for one. */
const LONG: Names[number] = ['Length', 'long'];
const LEAST_LONG = 20;

const LETTERS = 'x{0,4}[sl]|m|[2-6]x?l|(?:extra[\\s-]*|[2-6]?x{1,3}[\\s-]*)?(?:small|large)|medium';
const SIZES = `${LETTERS}|\\d{2}`;
const NUMBER = '\\d{1,3}(?:\\.\\d{1,3})?(?:\\s+[1-7]\\/[248](?!\\d)|\\s?[¼½¾⅛⅜⅝⅞])?';
// The word "in" alone is nearly always a preposition, as in "28 in black", unless the next thing that is named is another measurement.
const NEXT = '(?:chest|bust|length|sleeves?|shoulders?|waist|hem|inseam|rise|thighs?|legs?|hips?|knees?|neck|collar|top|front|total|body|(?:arm)?pits?|ptp|p2p|x)\\b';
const UNIT = `(?:\\s*-?(?:inch(?:es)?\\b|["”″]|''|cms?\\b|centimet(?:er|re)s?\\b)|-?in\\b|\\s+in\\b(?!\\s+(?!${NEXT})[a-z]))`;
const OF_SIZE = `[([]\\s*(?:size\\s+(?:${SIZES})|${LETTERS})\\s*[)\\]]`;
// A number on the next line belongs to the name above it only when that ends with a colon.
const ABOUT = '(?:[\\s:=~•*|()\\-–—]{0,6}|\\s*:[\\s¶]{1,6})(?:(?:is|are|measures?|measured|measurements?|approx(?:imate(?:ly)?)?\\.?|about|around|roughly|(?:laid|lying)\\s+flat|flat)\\b[\\s:=~.()\\-–—]{0,4}){0,3}';
const BEFORE = '[\\s\\-–()]{0,3}(?:(?:from|across|at|flat|the|mea?surements?)\\s+){0,3}';

interface Reader { names: Names; named: RegExp; counted: RegExp }
const readerOf = (names: Names): Reader => {
  const [any, long] = [names, [...names, LONG]].map((all) => all.map(([, words]) => `(${words})`).join('|'));
  return {
    names,
    named: new RegExp(`(?<![a-z])(?:${any})${ABOUT}(?<of>${OF_SIZE}\\s*)?(?<n>${NUMBER})(?![\\d%])(?<u>${UNIT})?(?<after>\\s*${OF_SIZE})?`, 'gi'),
    // "32 in inseam": the number stands first. A bare number there is nearly always something else.
    counted: new RegExp(`(?<![\\d.$]|\\d\\s?[-–/]\\s?)(?<n>${NUMBER})(?<u>${UNIT})${BEFORE}(?:${long})(?![a-z])`, 'gi'),
  };
};
const READERS = { tops: readerOf(TOPS), legs: readerOf(LEGS) };

const STATED_UNIT = /\b(?:measurements?|measured|measuring|dimensions?|sizes?)\b[^.\n]{0,40}?(?:\b(inches|inch|cm|centimeters|centimetres)\b|\((in|cm)\.?\))/i;
/** "Based on size 32", "Measurements (XL):". What was measured may be another size than the one for sale. */
const SAID_SIZE = new RegExp(`\\bmeasure(?:d|s|ments?)?\\s*(?:(?:are\\s+|were\\s+)?(?:taken\\s+|based\\s+)?(?:from|on|for|of)\\s+(?:an?\\s+)?size\\s+|\\(\\s*(?:size\\s+)?(?=[^()]{1,12}\\)))(${SIZES})\\b`, 'i');
/** A second number right behind the first: a range, or the choices of a whole style. */
const ANOTHER = new RegExp(`^\\s*(?:-|–|to\\b|or\\b|and\\b|,|/)\\s*${NUMBER}(${UNIT})?`, 'i');

/** `Extra-Large`, `XL` and `xl` are one size. */
export const sizeKey = (label: string): string => label.toLowerCase().replace(/^\s*[([]?\s*(?:size\s+)?|[)\]]?\s*$/g, '').replace(/extra/, 'x').replace(/small/, 's').replace(/medium/, 'm').replace(/large/, 'l').replace(/[\s-]/g, '').replace(/^([2-6])x(?=[sl])/, (_, n: string) => 'x'.repeat(Number(n)));
/** A text with its lines kept apart by a sign, because a number at the end of one line has nothing to do with the name that begins the next. */
export const linesOf = (value: string | undefined, max: number): string => plain((value ?? '').replace(/<(?:br|\/?(?:p|li|ul|div|tr|h[1-6]))\b[^>]*>|\r?\n/gi, ' ¶ $&'), max).replace(/(?:¶\s*)+/g, '¶ ');
const isCm = (unit: string): boolean => /^\s*-?c/i.test(unit);

/** Parts of a text that each begin with a size, such as "Small: Waist: 14 in ... Medium: Waist: 15 in". Without headings nobody can say which size was measured. */
function bySize(text: string, sizes: string[], names: Names): [size: string, text: string][] {
  if (sizes.length < 2) return [[sizes[0] ?? '', text]];
  const known = new Map(sizes.map((s) => [sizeKey(s), s]));
  const heads = [...text.matchAll(new RegExp(`(?<![\\w"”])(${SIZES})\\s*:?[\\s¶]+(?=(?:${names.map(([, words]) => words).join('|')})\\b)`, 'gi'))].filter((m) => known.has(sizeKey(m[1]!)));
  return heads.map((m, i) => [known.get(sizeKey(m[1]!))!, text.slice(m.index + m[0].length, heads[i + 1]?.index)]);
}

/**
 * The numbers in a seller's own words about one piece. Only those count whose measurement is named and whose unit is written, beside them or once for all.
 * A size that the text names for them has to be the one for sale.
 */
export function readTape(text: string, category: CategoryId | undefined, sizes: string[]): Tape {
  const out: Tape = { taped: [], bare: [] };
  if (!/\d/.test(text)) return out;
  const { names, named, counted } = READERS[isLegs(category) ? 'legs' : 'tops'];
  const stated = STATED_UNIT.exec(text);
  const fallback = stated ? (isCm(stated[1] ?? stated[2]!) ? 'cm' : 'in') : null;
  const keys = new Set(sizes.filter(Boolean).map(sizeKey));
  const another = (size: string | undefined) => !!size && keys.size > 0 && !keys.has(sizeKey(size));
  if (another(SAID_SIZE.exec(text)?.[1])) return out;
  for (const [size, part] of bySize(text, sizes, names)) {
    const seen = new Set<string>();
    const unsure: { name: string; n: string; in: boolean }[] = [];
    const find = (re: RegExp, at: number) => { re.lastIndex = at; return re.exec(part); };
    let [a, b] = [find(named, 0), find(counted, 0)];
    let nameFirst = false;
    while (a || b) {
      // Whichever begins first says how this seller writes, so that no number goes to the name of its neighbor. "22 in Pit to pit: 20 in" has a stray number in front.
      const overlap = !!a && !!b && b.index < a.index && a.index < b.index + b[0].length;
      const byName: boolean = !b || (!!a && (a.index <= b.index || (overlap && (nameFirst || /[:=]/.test(a[0])))));
      const hit = (byName ? a : b)!;
      let at = hit.index + hit[0].length;
      const { n, u, of, after } = hit.groups as { n: string; u?: string; of?: string; after?: string };
      const found = hit.slice(byName ? 1 : 3).findIndex((x) => x !== undefined);
      const name = (names[found] ?? LONG)[0];
      const unit = u ? (isCm(u) ? 'cm' : 'in') : fallback;
      let choice = false;
      for (let next = byName && !after ? ANOTHER.exec(part.slice(at)) : null; next; next = ANOTHER.exec(part.slice(at))) {
        // "30.5 in / 77.5 cm" is one length in two units. Everything else is a range, or the choices of a whole style.
        choice ||= !(u && next[1] && isCm(u) !== isCm(next[1]));
        at += next[0].length;
      }
      const tooShort = !byName && found >= names.length && Number.parseFloat(n) < LEAST_LONG * (unit === 'cm' ? 2.54 : 1);
      if (!choice && !tooShort && !another(of?.trim()) && !another(after?.trim()) && !seen.has(name)) {
        if (unit) { seen.add(name); out.taped.push({ size, name, value: `${n} ${unit}` }); } else unsure.push({ name, n, in: /^\s+in\b/i.test(part.slice(at)) });
      }
      nameFirst ||= byName;
      if (a && a.index < at) a = find(named, at);
      if (b && b.index < at) b = find(counted, at);
    }
    // Who writes one number in inches means the next "26 in" as well, whatever word follows.
    const inInches = out.taped.some((t) => t.size === size && t.value.endsWith('in'));
    for (const x of unsure) {
      if (seen.has(x.name)) continue;
      if (x.in && inInches) { seen.add(x.name); out.taped.push({ size, name: x.name, value: `${x.n} in` }); } else out.bare.push(`${x.name.toLowerCase()} ${x.n}`);
    }
  }
  return out;
}

const inches = (value: string): number => Number.parseFloat(value) / (value.endsWith('cm') ? 2.54 : 1);
/** More than any top measures across. Such a number goes all the way around, or is the chest of a person. */
const ACROSS = 36;
const goesAround = (t: Taped, legs: boolean): boolean => !legs && /^(Chest|Waist|Hem)$/.test(t.name) && inches(t.value) > ACROSS;

/** A piece without a label still has its numbers. They stand under the name that a single size goes by. */
export const NO_LABEL = 'One size';

/** The same numbers as a table, with one row for each size, as a list carries them. */
export function tapeChart(taped: Taped[], about: string, category: CategoryId): ListedPiece['chart'] | undefined {
  const good = taped.filter((t) => !goesAround(t, isLegs(category)));
  if (!good.length) return undefined;
  const [names, sizes] = [[...new Set(good.map((t) => t.name))], [...new Set(good.map((t) => t.size))]];
  return { rows: [['Size', ...names], ...sizes.map((s) => [s || NO_LABEL, ...names.map((name) => good.find((t) => t.size === s && t.name === name)?.value ?? '')])], about };
}

/** Shorts are sold by their inseam, and the style says it: `Relaxed 11" Rigby Cargo Short`, `Norvan Short 7"`, "a hiking short with a 9 inch inseam". */
const SHORT_LENGTH = '(?<![\\d.x]|\\d\\s?[-–/]\\s?)(\\d{1,2}(?:\\.5)?)\\s?-?\\s?(?:["”″]|\'\'|in\\b\\.?|inch(?:es)?\\b)';
const IN_NAME = new RegExp(`${SHORT_LENGTH}(?!\\s*(?:x|waist))`, 'i');
const IN_WORDS = new RegExp(`${SHORT_LENGTH}\\s*inseam`, 'i');
export function styleInseam(title: string, words: string, category: CategoryId, sizes: string[]): Taped[] {
  const n = category === 'shorts' ? (IN_NAME.exec(title) ?? IN_WORDS.exec(words))?.[1] : undefined;
  return n && Number(n) >= 3 && Number(n) <= 14 ? sizes.map((size) => ({ size, name: 'Inseam', value: `${n} in` })) : [];
}

/** What a seller says about the size beyond the label. These words stand behind the numbers, where a list would be cut. */
const REMARK = new RegExp(`\\b(?:${[
  '(?:no|missing)\\s+(?:care or size|size or care|size)\\s+tag', 'size tags?\\s[a-z ]{0,35}(?:missing|removed|cut off)', 'tagged\\s+(?:(?:as|an?)\\s+)?(?:size|x{0,3}[sml]\\b|small|medium|large|\\d)', 'labell?ed\\s+(?:as\\s+)?(?:size|x{0,3}[sml]\\b)',
  'fits\\s+(?:more\\s+)?(?:like\\s+)?(?:an?\\s+)?(?:size\\s+)?(?:men[\'’]?s\\s+)?(?:x{0,3}[sml]\\b|small|medium|large|big|tight|\\d{2}\\b)', 'runs\\s+(?:an?\\s+(?:bit|little)\\s+)?(?:small|large|big|slim)', 'true to size', 'siz(?:e|ing)\\s+(?:up|down)\\b',
  '(?:was|were|been|waist|professionally)\\s+(?:altered|tailored|shortened|hemmed)', 'altered\\s+(?:in|at|from)\\b', 'hemmed\\s+(?:to|at|from|up)\\b', '(?:waist|sleeves?|sides?|seams?|legs?)\\s+(?:(?:was|were|been|is|are)\\s+)?(?:taken\\s+(?:in|up)|let\\s+out)\\b', '(?:has|have)\\s+(?:been\\s+)?shrunk', 'shrank',
].join('|')})`, 'i');
export function sizeRemarks(text: string): string {
  if (!REMARK.test(text)) return '';
  const said = text.split(/(?<=[.!?*])\s+|\s*[•¶]\s*|(?<=["”])\s+(?=\*?[A-Z])/).map((s) => s.replace(/[*\s]+/g, ' ').trim());
  return [...new Set(said.filter((s) => REMARK.test(s)).map((s) => { const i = REMARK.exec(s)!.index; return s.length <= 120 ? s : s.slice(Math.max(0, s.lastIndexOf(' ', Math.max(0, i - 40))), i + 80).trim(); }))].slice(0, 3).join(' ');
}
