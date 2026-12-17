import { parseLength, toCm } from '@/engine/units';
import type { Unit } from '@/engine/types';

const LENGTH = /^(?!.*\b(opening|width|from (the )?shoulder)\b).*\bsleeve\b/i;
const SHOULDER = /^(?!.*\bsleeve\b).*\bshoulder\b/i;

/**
 * Some shops measure a sleeve from the center back, over the shoulder, and call it `Sleeve Length` all the same. Read as it stands, a tee would have
 * sleeves of 45 cm. The shortest size gives it away: no sleeve from the shoulder is 36 to 50 cm on a short sleeve, or 74 cm on a long one.
 * With half the shoulder taken off it is the sleeve everybody else means. Without a shoulder in the table it keeps its name, so that it is not compared.
 * Takes a table with the names of the measurements in its first row.
 */
export function sleevesFromShoulder(rows: string[][], unit: Unit): string[][] {
  const [head = [], ...body] = rows;
  const sleeve = head.findIndex((h) => LENGTH.test(h));
  const shoulder = head.findIndex((h) => SHOULDER.test(h));
  const cm = (row: string[], i: number) => { const v = parseLength(row[i] ?? ''); return v ? toCm(v.value, v.unit ?? unit) : null; };
  const lengths = sleeve < 0 ? [] : body.flatMap((r) => cm(r, sleeve) ?? []);
  const least = Math.min(...lengths);
  if (!lengths.length || least < 36 || (least > 50 && least < 74)) return rows;
  const named = (name: string) => head.map((h, i) => (i === sleeve ? name : h));
  if (shoulder < 0) return [named('Sleeve length from center back'), ...body];
  return [named('Sleeve from shoulder'), ...body.map((r) => r.map((c, i) => {
    const [all, across] = i === sleeve ? [cm(r, sleeve), cm(r, shoulder)] : [null, null];
    return i !== sleeve ? c : all && across ? `${Math.round((all - across / 2) * 10) / 10} cm` : '';
  }))];
}
