import type { Product } from '@/contract/v1';

export interface Pick { size: string; colour: string }
type Piece = { sizes: string[]; colours: string[]; variants: { colour: string; availability: string }[]; chosen: Product['chosen']; analysis: { closestSize: string | null } };

const known = (list: string[], ...wishes: (string | null | undefined)[]) => wishes.find((w): w is string => !!w && list.includes(w));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The color and size to open on. A size nobody chose or advised stays empty, so it can never be saved by accident. */
export function firstPick(p: Piece, address: { get(name: string): string | null }, usualSize: string): Pick {
  const colour = known(p.colours, address.get('color'), p.chosen?.colour, p.variants.find((v) => v.availability === 'in_stock')?.colour, p.colours[0]) ?? '';
  const only = p.sizes.length === 1 ? p.sizes[0] : undefined;
  return { colour, size: known(p.sizes, address.get('size'), p.chosen?.size, p.analysis.closestSize, p.sizes.find((s) => same(s, usualSize)), only) ?? '' };
}
