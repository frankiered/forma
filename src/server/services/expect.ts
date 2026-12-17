import type { CategoryId } from '@/domain/categories';
import type { Measurement, Stretch } from '@/engine/types';
import { expectedFor, sizesMade } from '@/sizing/model';
import type { Expected, FitSigns } from '@/sizing/types';
import { fitSigns } from '@/sizing/words';
import type { ParsedBodyRange } from '../import/types';

/** What can be said about a piece beyond its own numbers. It is about the garment and never about a person, so one answer serves everybody. */
export interface Outlook { signs: FitSigns; /** By size, every measurement with its error and where it comes from. */ bySize: Map<string, Expected> }
export interface Looked {
  retailer: string; brand: string; title: string; category: CategoryId; composition: string; fitText: string; condition?: 'new' | 'used' | 'unknown';
  sizes: string[]; bodyRanges: Pick<ParsedBodyRange, 'size' | 'measure' | 'minCm' | 'maxCm'>[]; resolved: Record<string, { measurements: Record<string, Measurement> }>;
}

export function outlookFor(p: Looked): Outlook {
  const signs = fitSigns({ title: p.title, text: p.fitText, composition: p.composition, category: p.category, brand: p.brand });
  // Only sizes that somebody measured. An empty one would look like a measured one to the model.
  const measured = Object.fromEntries(p.sizes.flatMap((s) => (Object.keys(p.resolved[s]?.measurements ?? {}).length ? [[s, p.resolved[s]!.measurements]] : [])));
  return {
    signs,
    bySize: expectedFor({ brand: p.brand, store: p.retailer, category: p.category, title: p.title, text: p.fitText, sizes: p.sizes, signs, measured, bodyRanges: p.bodyRanges, ...(p.condition === 'used' ? { used: true } : {}) }),
  };
}

const LETTERS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const WAISTS = ['28', '29', '30', '31', '32', '33', '34', '36', '38', '40'];
/** The sizes to judge where a store's list names none: those of the brand's own chart, or else the ones that nearly everybody makes. */
export function usualSizes(p: Pick<Looked, 'retailer' | 'brand' | 'title' | 'category' | 'composition' | 'fitText'>): string[] {
  const signs = fitSigns({ title: p.title, text: p.fitText, composition: p.composition, category: p.category, brand: p.brand });
  const made = sizesMade({ brand: p.brand, store: p.retailer, category: p.category, title: p.title, signs });
  return made.length ? made : ['trousers', 'jeans', 'shorts'].includes(p.category) ? WAISTS : LETTERS;
}

/** The stretch that the store states is as good as one typed in. One worked out from the fabric only leans. */
export function stretchOf(stated: Stretch, signs: FitSigns): { stretch: Stretch; likelyStretch: Stretch | null } {
  if (stated !== 'unknown' || !signs.stretch) return { stretch: stated, likelyStretch: null };
  return signs.stretch.sure ? { stretch: signs.stretch.level, likelyStretch: null } : { stretch: 'unknown', likelyStretch: signs.stretch.level };
}
