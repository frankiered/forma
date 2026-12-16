/** Believable flat values for an adult garment, in cm. Wider than for a tee, because shirts, knitwear and jackets are cut larger. */
const RANGES: Record<string, [number, number]> = {
  shoulder: [30, 75], chest: [35, 78], waist: [30, 78], hem: [30, 78], frontLength: [45, 110], backLength: [45, 110], sideLength: [25, 75], centerFrontLength: [40, 95], sleeveLength: [8, 75], sleeveOpening: [7, 30], upperSleeve: [9, 32],
  collar: [12, 30], armhole: [13, 40], acrossBack: [28, 70], scoopDepth: [0.5, 20], neck: [30, 55], cuff: [7, 18], lapel: [4, 16],
  trouserWaistband: [30, 70], hip: [35, 80], thigh: [20, 48], frontRise: [15, 50], inseam: [8, 100], legOpening: [10, 45], knee: [12, 35],
};
const within = (cm: number, [low, high]: [number, number]) => cm >= low && cm <= high;

/** Why a number cannot be the flat measurement it claims to be. Null when it can. Nothing is ever halved or converted to make it fit. */
export function implausible(field: string, value: number, unit: 'cm' | 'in', loop: boolean): string | null {
  const range = RANGES[field];
  const cm = unit === 'in' ? value * 2.54 : value;
  if (!range) return 'Forma cannot check this kind of number.';
  if (within(cm, range)) return null;
  if (loop && within(cm / 2, range)) return 'This looks like the number all the way around. Forma compares flat widths, so check how the shop measured it.';
  if (unit === 'cm' && within(cm * 2.54, range)) return 'This looks like inches, but the answer says cm.';
  return 'This is not a believable number for this measurement.';
}
