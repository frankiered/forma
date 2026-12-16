import type { Field, Unit } from './types';

export const CM_PER_IN = 2.54;

/** Widths that exist as a closed loop, so half the loop is the flat width. */
const LOOP_FIELDS: readonly Field[] = ['chest', 'waist', 'hem', 'sleeveOpening', 'upperSleeve'];

export const toCm = (value: number, unit: Unit): number => (unit === 'in' ? value * CM_PER_IN : value);
export const fromCm = (cm: number, unit: Unit): number => (unit === 'in' ? cm / CM_PER_IN : cm);

/** Removes binary rounding noise without hiding a real difference. */
export const tidy = (n: number): number => Math.round(n * 1e6) / 1e6;

export function formatNumber(cm: number, unit: Unit): string {
  const factor = unit === 'in' ? 100 : 10;
  return String(Math.round(tidy(fromCm(cm, unit)) * factor) / factor);
}
export const formatLength = (cm: number, unit: Unit): string => `${formatNumber(cm, unit)} ${unit}`;

/** Signed difference, such as "+1.5 cm". */
export function formatDifference(cm: number, unit: Unit): string {
  const text = formatNumber(Math.abs(cm), unit);
  if (Number(text) === 0) return `0 ${unit}`;
  return `${cm > 0 ? '+' : '−'}${text} ${unit}`;
}

const FRACTIONS: Record<string, string> = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅓': '1/3', '⅔': '2/3' };

/** Reads one length. A range, a label or an empty cell returns null, never zero. */
export function parseLength(text: string): { value: number; unit: Unit | null } | null {
  const clean = text
    .replace(/[¼½¾⅛⅜⅝⅞⅓⅔]/g, (c) => ` ${FRACTIONS[c]}`)
    .replace(/[”″]/g, '"')
    .replace(/(\d),(\d)/g, '$1.$2')
    .trim()
    .toLowerCase();
  const match = /^(?:(\d+(?:\.\d+)?)(?:\s+(\d+)\/(\d+))?|(\d+)\/(\d+))\s*(cm|centimet(?:er|re)s?|in|inch|inches|")?\.?$/.exec(clean);
  if (!match) return null;
  const [, whole, n1, d1, n2, d2, unitText] = match;
  const fraction = (n?: string, d?: string) => (n && d && Number(d) !== 0 ? Number(n) / Number(d) : 0);
  const value = whole ? Number(whole) + fraction(n1, d1) : fraction(n2, d2);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = !unitText ? null : unitText.startsWith('c') ? 'cm' : 'in';
  return { value, unit };
}

/** Flat width from a garment circumference. Null for shoulder, collar and every length. */
export const halveCircumference = (field: Field, circumference: number): number | null =>
  LOOP_FIELDS.includes(field) ? circumference / 2 : null;

/** Approximate circumference from a flat width. Null where doubling has no meaning. */
export const approxCircumference = (field: Field, flat: number): number | null => (LOOP_FIELDS.includes(field) ? flat * 2 : null);

export const isLoopField = (field: Field): boolean => LOOP_FIELDS.includes(field);
