/** `second` is the other number of a label such as 32x30 or 15.5/34: the inseam, or the sleeve. */
export interface SizeName { system: string | null; size: string; length: string | null; second: string | null }

const WORDS: Record<string, string> = { SMALL: 'S', MEDIUM: 'M', LARGE: 'L' };
const LETTER: Record<string, string> = { R: 'regular', S: 'short', L: 'long', T: 'tall' };
export const SIZE_SYSTEM = 'US|UK|EU|IT|FR|JP';

/** A length option in one word. Null when the text is something else, such as a fit name. */
export const lengthName = (text: string | undefined | null): string | null => {
  const word = (text ?? '').trim().toLowerCase().replace(/^reg$/, 'regular');
  return ['short', 'regular', 'tall', 'long'].includes(word) ? word : null;
};

/** Splits a label such as "IT 48", "M / Short", "W32 L30" or "40R" into its parts. XXL, 2XL and XX-Large come out the same. */
export function readSize(label: string): SizeName {
  let size = label.trim().slice(0, 40).toUpperCase().replace(/\s+/g, ' ').replace(/["”″]/g, '').replace(/ ?½| 1\/2\b/, '.5');
  const system = new RegExp(`^(${SIZE_SYSTEM})[ -]?(?=\\d)|(?<=\\d)[ -]?(${SIZE_SYSTEM})$`).exec(size);
  if (system) size = size.replace(system[0], '');
  const length = /[ \-/(,]+(SHORT|TALL|LONG|REGULAR|REG)\)?$/.exec(size);
  if (length) size = size.slice(0, length.index);
  // `32/33` is one size between two waists, so the smaller one finds it. In `30 32` and `30x32` the second number is the leg, which may have a half or be short.
  const between = /^(\d{2}) ?\/ ?(\d{2})$/.exec(size);
  if (between && Number(between[2]) === Number(between[1]) + 1) size = between[1]!;
  const pair = /^W? ?(\d{2}(?:\.5)?) ?W? ?(?:[X×/] ?L?|L| (?=\d)) ?(2[6-9]|3[0-8]) ?L?$/.exec(size) ?? /^W? ?((?:2[2-9]|[345]\d)(?:\.5)?) ?W? ?(?:[X×] ?L?|L| (?=\d)) ?(\d|[12]\d|3[0-8])(?:\.\d+)? ?L?$/.exec(size);
  const cut = pair ? null : /^(2[4-9]|[3-5]\d|60) ?([RSLT])$/.exec(size) ?? /^(M|L|\d?XL)(T)$/.exec(size);
  size = (pair?.[1] ?? cut?.[1] ?? size).replace(/^W ?(\d{2})$|^(\d{2}) ?W$/, '$1$2')
    .replace(/^(EXTRA|X{1,4})[ -]?(SMALL|LARGE)$/, (_, x: string, end: string) => `${x === 'EXTRA' ? 'X' : x}${end[0]}`)
    .replace(/^([2-6])X?[ -]?(SMALL|LARGE)$/, (_, n: string, end: string) => `${n}X${end[0]}`);
  size = (WORDS[size] ?? size).replace(/^(X{2,5})([SL])$/, (_, x: string, end: string) => `${x.length}X${end}`);
  return { system: system?.[1] ?? system?.[2] ?? null, size, length: lengthName(length?.[1]) ?? (cut ? LETTER[cut[2]!]! : null), second: pair?.[2] ?? null };
}
