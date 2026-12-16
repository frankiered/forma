import type { BodyReference } from './types';

export interface BodyChartRow {
  size: string;
  measure: 'chest' | 'waist' | 'hip' | 'neck' | 'height' | 'other';
  minCm: number;
  maxCm: number;
}

/**
 * Reads a "to fit" chart. It says which label the brand would give you.
 * It cannot say how the garment fits, so it never returns a score.
 */
export function bodyChartGuidance(rows: BodyChartRow[], body: BodyReference): { sizes: string[]; text: string } | null {
  const chest = body.fullChestCm;
  const rowsForChest = rows.filter((r) => r.measure === 'chest').sort((a, b) => a.minCm - b.minCm);
  if (chest === null || !rowsForChest.length) return null;
  const distance = (r: BodyChartRow) => Math.max(r.minCm - chest, chest - r.maxCm, 0);
  const inside = rowsForChest.filter((r) => distance(r) === 0);
  const near = rowsForChest.filter((r) => distance(r) <= 1);
  const chosen = inside.length === 1 && near.length === 1 ? inside : near;
  if (!chosen.length) {
    const closest = [...rowsForChest].sort((a, b) => distance(a) - distance(b))[0]!;
    return { sizes: [], text: `Provisional brand guidance: your chest falls outside this chart. ${closest.size} is the nearest label.` };
  }
  const sizes = chosen.map((r) => r.size);
  return {
    sizes,
    text: `Provisional brand guidance: this body chart points to ${sizes.join(' or ')}. It describes who the brand cuts for, not the garment, so it gives no fit score.`,
  };
}
