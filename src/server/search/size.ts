export interface SizeName { system: string | null; size: string; length: string | null }

const WORDS: Record<string, string> = { 'EXTRA SMALL': 'XS', 'X-SMALL': 'XS', SMALL: 'S', MEDIUM: 'M', LARGE: 'L', 'X-LARGE': 'XL', 'EXTRA LARGE': 'XL', 'XX-LARGE': '2XL' };
export const SIZE_SYSTEM = 'US|UK|EU|IT|FR|JP';

/** A length option in one word. Null when the text is something else, such as a fit name. */
export const lengthName = (text: string | undefined | null): string | null => {
  const word = (text ?? '').trim().toLowerCase().replace(/^reg$/, 'regular');
  return ['short', 'regular', 'tall', 'long'].includes(word) ? word : null;
};

/** Splits a label such as "IT 48" or "M / Short" into its parts. XXL and 2XL come out the same. */
export function readSize(label: string): SizeName {
  let size = label.trim().slice(0, 40).toUpperCase().replace(/\s+/g, ' ');
  const system = new RegExp(`^(${SIZE_SYSTEM})[ -]?(?=\\d)|(?<=\\d)[ -]?(${SIZE_SYSTEM})$`).exec(size);
  if (system) size = size.replace(system[0], '');
  const length = /[ \-/(,]+(SHORT|TALL|LONG|REGULAR|REG)\)?$/.exec(size);
  if (length) size = size.slice(0, length.index);
  size = (WORDS[size] ?? size).replace(/^(X{2,5})([SL])$/, (_, x: string, end: string) => `${x.length}X${end}`);
  return { system: system?.[1] ?? system?.[2] ?? null, size, length: lengthName(length?.[1]) };
}
