import { FIELD_LABELS } from '@/engine/settings';
import { FIELDS, type Field } from '@/engine/types';

export interface CategoryField {
  key: string;
  label: string;
  /** How to take the measurement. */
  how: string;
  /** Closed loop, so a circumference can be halved to a flat width. */
  loop?: boolean;
}
export interface Category {
  label: string;
  calibrated: boolean;
  fields: CategoryField[];
}

const HOW: Record<Field, string> = {
  shoulder: 'Across the back, shoulder seam to shoulder seam.',
  chest: 'Pit to pit, flat.',
  waist: 'Across the body, 20 cm below the pits.',
  hem: 'Across the bottom edge.',
  frontLength: 'High shoulder beside the collar, down to the bottom.',
  sleeveLength: 'Outer seam, shoulder to sleeve edge.',
  sleeveOpening: 'Across the sleeve edge, flat.',
  collar: 'Inside width of the collar.',
  backLength: 'Center back collar base to the bottom.',
  upperSleeve: 'Across the sleeve, 2.5 cm below the underarm.',
  armhole: 'Straight down from shoulder to underarm.',
  centerFrontLength: 'Center front collar base to the bottom.',
  sideLength: 'Underarm to the bottom at the side.',
  scoopDepth: 'How far the curve drops below the side.',
  acrossBack: 'Armhole seam to armhole seam, halfway down the armhole.',
};
const LOOPS: Field[] = ['chest', 'waist', 'hem', 'sleeveOpening', 'upperSleeve'];
const topField = (key: Field): CategoryField => ({ key, label: FIELD_LABELS[key], how: HOW[key], loop: LOOPS.includes(key) });
const tops = (...keys: Field[]) => keys.map(topField);

const legs: CategoryField[] = [
  { key: 'trouserWaistband', label: 'Waistband', how: 'Across the waistband, flat.', loop: true },
  { key: 'hip', label: 'Hip', how: 'Across the widest part of the seat.', loop: true },
  { key: 'thigh', label: 'Thigh', how: 'Across the leg at the crotch.', loop: true },
  { key: 'frontRise', label: 'Front rise', how: 'Crotch seam to the top of the waistband.' },
  { key: 'inseam', label: 'Inseam', how: 'Crotch seam to the hem.' },
  { key: 'outseam', label: 'Full length', how: 'Along the side, top of the waistband to the hem.' },
  { key: 'legOpening', label: 'Leg opening', how: 'Across the hem, flat.', loop: true },
];

/** Only tees are scored. The rest have their own measurements and are stored for reference. */
export const CATEGORIES = {
  tshirt: { label: 'T-shirt', calibrated: true, fields: tops(...FIELDS) },
  polo: { label: 'Polo', calibrated: false, fields: tops('shoulder', 'chest', 'waist', 'hem', 'frontLength', 'backLength', 'sleeveLength', 'sleeveOpening', 'collar') },
  shirt: {
    label: 'Shirt', calibrated: false,
    fields: [...tops('shoulder', 'chest', 'waist', 'hem', 'frontLength', 'backLength', 'sleeveLength', 'upperSleeve'), { key: 'neck', label: 'Neck', how: 'Button to buttonhole.' }, { key: 'cuff', label: 'Cuff', how: 'Across the buttoned cuff.', loop: true }],
  },
  knitwear: { label: 'Knitwear', calibrated: false, fields: tops('shoulder', 'chest', 'waist', 'hem', 'frontLength', 'backLength', 'sleeveLength', 'upperSleeve') },
  jacket: { label: 'Jacket', calibrated: false, fields: [...tops('shoulder', 'chest', 'waist', 'hem', 'frontLength', 'backLength', 'sleeveLength'), { key: 'lapel', label: 'Lapel', how: 'Widest point, straight across.' }] },
  trousers: { label: 'Trousers', calibrated: false, fields: legs },
  jeans: { label: 'Jeans', calibrated: false, fields: [...legs, { key: 'knee', label: 'Knee', how: 'Across the leg, halfway down the inseam.', loop: true }] },
  shorts: { label: 'Shorts', calibrated: false, fields: legs },
} as const satisfies Record<string, Category>;

export type CategoryId = keyof typeof CATEGORIES;
export const CATEGORY_IDS = Object.keys(CATEGORIES) as [CategoryId, ...CategoryId[]];

export const categoryOf = (id: string): Category => CATEGORIES[id as CategoryId] ?? CATEGORIES.tshirt;
export const categoryField = (category: string, key: string): CategoryField | undefined => categoryOf(category).fields.find((f) => f.key === key);
export const isEngineField = (key: string): key is Field => (FIELDS as readonly string[]).includes(key);
