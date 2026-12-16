import type { BodyChartRow } from '@/engine/bodyChart';
import type { Cut, HemType, Landmark, Method, Reliability, Unit } from '@/engine/types';
import type { CategoryId } from '@/domain/categories';

export type Availability = 'in_stock' | 'out_of_stock' | 'unknown';

export interface ParsedVariant {
  colour: string; size: string; price: number | null; currency: string; availability: Availability;
  /** Set when sources on the page disagree about this variant. */
  note: string;
  url: string;
  /** Only identifiers the page states. A shop's own stock number is not a style code. */
  gtin?: string; colourCode?: string;
  /** Length option, such as Short in "M Short". Two lengths are never the same size. */
  length?: string;
}
export interface ParsedMeasurement {
  size: string; field: string; cm: number; originalValue: number; originalUnit: Unit;
  method: Method; landmark: Landmark; reliability: Reliability; excerpt: string;
}
export interface ParsedBodyRange extends BodyChartRow {
  original: string;
}
export interface ParsedEvidence {
  field: string; value: string; excerpt: string; reliability: Reliability;
}
export interface Rejection {
  what: string; why: string;
}

/** What an adapter found on a page. Anything it could not find is empty or unknown, never guessed. */
export interface ParsedProduct {
  retailer: string; url: string; title: string; brand: string; reference: string; category: CategoryId; country: string; currency: string;
  composition: string; cut: Cut; hemType: HemType; fitText: string; imageUrl: string | null;
  variants: ParsedVariant[]; measurements: ParsedMeasurement[]; bodyRanges: ParsedBodyRange[]; evidence: ParsedEvidence[];
  notes: string[]; rejected: Rejection[]; fetchedAt: string;
  /** Larger pictures first. `imageUrl` is the first of them. */
  images?: string[];
  condition?: 'new' | 'used' | 'unknown';
  /** Who sells it, when that is not the shop itself. */
  seller?: string;
  /** Set for one-off items that are gone. */
  sold?: boolean;
  styleCode?: string; season?: string;
}
