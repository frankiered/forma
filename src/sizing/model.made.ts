import type { CategoryId } from '@/domain/categories';
import { ASSUMED_LETTERS } from './model.assumed';
import type { chartBook, Open } from './model.charts';
import type { ModelPiece } from './model.core';
import { kindOf } from './model.kinds';
import { onLegs, readLabels, type Label } from './model.labels';

const MOST = 12;
/** Some charts were read from a page that gives the numbers of one size only. That is not the range a brand makes. */
const FEWEST = 3;
type Made = { size: string; label: Label; letter: boolean };

/** The labels of one chart that are whole sizes, smallest first. `also` takes the other spelling where a row has one. */
function labelsOf(chart: Open['chart'], category: CategoryId, letters: boolean): Made[] {
  const read = (names: string[]) => { const labels = readLabels(category, names); return names.flatMap((size): Made[] => { const label = labels.get(size); return label && !label.length ? [{ size: size.trim(), label, letter: label.scale === 'letter' }] : []; }); };
  const printed = read(chart.sizes.map(([size]) => size));
  const others = printed.some((m) => m.letter === letters) ? [] : read(chart.sizes.flatMap(([, also]) => also)).filter((m) => m.letter === letters);
  // A printed garment chart is in the maker's own sizes. A size chart for bodies often gives two systems beside each other.
  const all = chart.of === 'body' && others.length >= 3 ? others : printed;
  const one = all.some((m) => m.letter) && all.some((m) => !m.letter) ? all.filter((m) => m.letter === letters) : all;
  // `30` and `EU 46` are two names for one waist, so a run keeps to one way of counting: inches on legs, or else the one with the most sizes.
  const scales = [...new Set(one.map((m) => m.label.scale))].map((scale) => ({ scale, n: one.filter((m) => m.label.scale === scale).length }));
  const main = (onLegs(category) && scales.find((s) => s.scale === 'us' && s.n >= FEWEST)) || [...scales].sort((a, b) => b.n - a.n)[0];
  const at = ({ label }: Made) => label.cm ?? ASSUMED_LETTERS[onLegs(category) ? 'waist' : 'chest'][label.letters[0]!] ?? 0;
  const seen = new Set<string>();
  return one.flatMap((m): Made[] => {
    if (m.label.scale !== main?.scale || seen.has(m.label.key)) return [];
    seen.add(m.label.key);
    // `32x30` and `32x34` are one waist, and `15.5/34` is one collar.
    return [m.label.secondCm === null ? m : { ...m, size: /\d{2}(?:\.\d+)?/.exec(m.size)![0] }];
  }).sort((a, b) => at(a) - at(b));
}

export function makeSizes(book: ReturnType<typeof chartBook>): (piece: Pick<ModelPiece, 'brand' | 'store' | 'category' | 'title' | 'signs'>) => string[] {
  return ({ brand, store, category, title, signs }) => {
    const charts = book.pick(brand, store, category, title, signs, kindOf(category, title, signs).sleeves, [], new Map());
    const letters = !onLegs(category);
    const read = (list: Open[]) => list.map((o) => labelsOf(o.chart, category, letters)).filter((l) => l.length >= FEWEST);
    const garment = read([...charts.model, ...charts.cut, ...charts.any, ...charts.other]);
    // Of the brand's own size charts, the one in letters for tops and in numbers for legs.
    const body = garment.length ? [] : read(charts.body);
    const made = garment[0] ?? body.find((l) => l[0]!.letter === letters) ?? body[0] ?? [];
    // Too many to show: the ones in the middle, where most people are.
    const from = Math.max(0, Math.floor((made.length - MOST) / 2));
    return made.slice(from, from + MOST).map((m) => m.size);
  };
}
