import type { CategoryId } from '@/domain/categories';
import { brandKey, type Chart } from './model.charts';
import { makeModel, type Learned, type Measured, type ModelPiece, type Trusted } from './model.core';
import { learn, type Sample } from './model.learn';
import { onLegs } from './model.labels';
import type { Guess } from './types';

/**
 * Proof that the errors are honest. One brand at a time is taken out, the model learns from the others, and then says what that brand's pieces measure.
 * What is asked for decides what the model may know: nothing but the label, the brand's size chart, its garment charts, its other pieces, or a part of the piece itself.
 */
export type Asked = 'label' | 'body_chart' | 'garment_chart' | 'other pieces' | 'from the chest or waist' | 'from one size';
export interface Miss { brand: string; used: boolean; category: CategoryId; field: string; asked: Asked; /** Guess minus truth. */ off: number; sd: number; weight: number; from: Guess['from']; why: string; title: string; size: string }

const tape = (cm: number): Measured => ({ cm, landmark: 'similar', method: 'flat_retailer', reliability: 'retailer_product' });
export const pieceOf = (s: Sample, measured: ModelPiece['measured'] = {}): ModelPiece => ({
  brand: s.brand, store: s.store, category: s.category, title: s.title, signs: s.signs, ...(s.sleeves ? { sleeves: s.sleeves } : {}), used: !!s.used, sizes: s.sizes.map((x) => x.size), measured, bodyRanges: [],
});
/** Every n-th, so that one large brand does not take all the time. */
const some = <T>(all: T[], most: number): T[] => (all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.floor((i * all.length) / most)]!));

const FAMILIES = [['zara', 'massimodutti'], ['gap', 'bananarepublic', 'oldnavy'], ['levis', 'dockers'], ['carhartt', 'carharttwip']];

export function leaveOut(samples: readonly Sample[], charts: readonly Chart[], most = 60): Miss[] {
  const misses: Miss[] = [];
  const count = new Map<string, number>();
  for (const s of samples) count.set(brandKey(s.brand), (count.get(brandKey(s.brand)) ?? 0) + 1);
  // A brand with many pieces leaves on its own. The small ones leave a few together, which is the harder test and not the easier one.
  const groups = new Map<string, string[]>();
  let small = 0;
  for (const [brand, n] of count) { const group = n >= 12 ? brand : `small ${small++ % 12}`; groups.set(group, [...(groups.get(group) ?? []), brand]); }
  for (const gone of groups.values()) {
    const mine = samples.filter((s) => gone.includes(brandKey(s.brand)));
    // Brands of one house may share their patterns, so none of them may tell about another.
    const family = [...gone, ...FAMILIES.filter((f) => f.some((b) => gone.includes(b))).flat()];
    const others = samples.filter((s) => !family.includes(brandKey(s.brand)));
    const isMine = (c: Chart) => c.brands.some((b) => family.includes(b));
    const without = charts.filter((c) => !isMine(c));
    const strangers = learn(others, without, [...new Set(mine.map((s) => s.category))]);
    const ask = (model: ReturnType<typeof makeModel>, asked: Asked, s: Sample, measured: ModelPiece['measured'] = {}, only: (from: Guess['from'], size: string, field: string) => boolean = () => true) => {
      const said = model(pieceOf(s, measured));
      const found: Miss[] = [];
      for (const { size, is } of s.sizes) for (const [field, cm] of Object.entries(is)) {
        const g = said.get(size)?.[field];
        if (g && g.from !== 'piece' && only(g.from, size, field)) found.push({ brand: brandKey(s.brand), used: !!s.used, category: s.category, field, asked, off: g.cm - cm, sd: g.sd, from: g.from, why: g.why, title: s.title, size, weight: 1 / s.sizes.length });
      }
      // A chart that is right to the millimeter was read from this very piece, and proves nothing.
      if (asked === 'garment_chart' && found.filter((m) => Math.abs(m.off) < 0.15).length * 2 >= found.length) return;
      misses.push(...found);
    };
    const blind = makeModel(strangers, without);
    const withBody = makeModel(strangers, [...without, ...charts.filter((c) => isMine(c) && c.of === 'body')]);
    const withCharts = charts.some((c) => isMine(c) && c.of === 'garment' && !c.pieces) ? makeModel(strangers, [...without, ...charts.filter((c) => isMine(c) && !c.pieces)]) : null;
    for (const s of some(mine, most)) {
      ask(blind, 'label', s);
      ask(withBody, 'body_chart', s, {}, (from) => from === 'body_chart');
      if (withCharts) ask(withCharts, 'garment_chart', s, {}, (from) => from === 'garment_chart');
      const lead = onLegs(s.category) ? 'trouserWaistband' : 'chest';
      const known = Object.fromEntries(s.sizes.flatMap(({ size, is }) => (is[lead] === undefined ? [] : [[size, { [lead]: tape(is[lead]) }]])));
      if (Object.keys(known).length) ask(blind, 'from the chest or waist', s, known, (from) => from === 'derived');
      if (s.sizes.length > 2) {
        const middle = s.sizes[Math.floor((s.sizes.length - 1) / 2)]!;
        ask(blind, 'from one size', s, { [middle.size]: Object.fromEntries(Object.entries(middle.is).map(([f, cm]) => [f, tape(cm)])) }, (from) => from === 'derived');
      }
    }
    // Half of the brand's pieces say how the brand cuts, and the other half is asked.
    if (gone.length === 1) for (const category of new Set(mine.map((s) => s.category))) {
      const group = mine.filter((s) => s.category === category && !s.used);
      if (group.length < 6) continue;
      const [a, b] = [group.filter((_, i) => i % 2 === 0), group.filter((_, i) => i % 2 === 1)];
      const informed = makeModel(learn([...others, ...a], without, [category]), without);
      for (const s of some(b, most / 2)) ask(informed, 'other pieces', s, {}, (from) => from === 'garment_chart');
    }
  }
  return misses;
}

const TRUSTED: Record<Asked, Trusted> = { label: 'label', body_chart: 'body_chart', garment_chart: 'garment_chart', 'other pieces': 'garment_chart', 'from the chest or waist': 'fields', 'from one size': 'sizes' };
/** So many brands the next wider group is worth: all brands for a garment, and the garment for one of its measurements. */
const GROUP_WORTH = 6;
/** What the errors must be multiplied with so that two thirds of the misses are inside. A group with few brands stays near the wider one. */
export function trustOf(misses: readonly Miss[]): Learned['trust'] {
  const out: Learned['trust'] = {};
  for (const from of new Set(Object.values(TRUSTED))) {
    const mine = misses.filter((m) => TRUSTED[m.asked] === from);
    if (!mine.length) continue;
    const of: Record<string, number> = (out[from] = {});
    const settle = (key: string, group: Miss[], wider: number): number => {
      const [r] = reportOn(group.map((m) => ({ ...m, off: m.off / m.sd })), () => key);
      // Nine times out of ten a group with few misses looks surer than it is, so nothing is trusted much more than its own error says.
      return (of[key] = Math.exp((r!.brands * Math.log(Math.max(0.5, Math.min(2.5, r!.typical))) + GROUP_WORTH * Math.log(wider)) / (r!.brands + GROUP_WORTH)));
    };
    const all = settle('all', mine, 1);
    for (const category of new Set(mine.map((m) => m.category))) {
      const garment = mine.filter((m) => m.category === category);
      const t = settle(category, garment, all);
      for (const field of new Set(garment.map((m) => m.field))) settle(`${category} ${field}`, garment.filter((m) => m.field === field), t);
    }
  }
  return out;
}
/** The same misses with the errors that the other brands would have given them. Whoever is asked has no part in the answer. */
export function trusted(misses: readonly Miss[], parts = 5): Miss[] {
  const brands = [...new Set(misses.map((m) => m.brand))];
  const part = new Map(brands.map((b, i) => [b, i % parts]));
  return Array.from({ length: parts }, (_, i) => {
    const trust = trustOf(misses.filter((m) => part.get(m.brand) !== i));
    return misses.filter((m) => part.get(m.brand) === i).map((m) => { const t = trust[TRUSTED[m.asked]]; return { ...m, sd: m.sd * (t?.[`${m.category} ${m.field}`] ?? t?.[m.category] ?? t?.all ?? 1) }; });
  }).flat();
}

export interface Report { key: string; pieces: number; brands: number; /** On average too large or too small. */ bias: number; /** Two thirds of the misses are smaller. */ typical: number; /** What the model thought that number would be. */ promised: number; /** Share of truths inside one `sd`. Two thirds is right. */ inside: number }
/** Every brand counts with the root of its pieces, so that neither one large shop nor many single pieces decide alone. */
export function reportOn(misses: readonly Miss[], by: (m: Miss) => string): Report[] {
  const groups = new Map<string, Miss[]>();
  for (const m of misses) groups.set(by(m), [...(groups.get(by(m)) ?? []), m]);
  return [...groups].map(([key, all]) => {
    const perBrand = new Map<string, number>();
    for (const m of all) perBrand.set(m.brand, (perBrand.get(m.brand) ?? 0) + m.weight);
    const w = all.map((m) => m.weight / Math.sqrt(perBrand.get(m.brand)!));
    const total = w.reduce((a, b) => a + b, 0);
    const average = (f: (m: Miss) => number) => all.reduce((a, m, i) => a + f(m) * w[i]!, 0) / total;
    const order = all.map((m, i) => [Math.abs(m.off), w[i]!] as const).sort((a, b) => a[0] - b[0]);
    let passed = 0, typical = 0;
    for (const [off, weight] of order) { passed += weight; typical = off; if (passed >= total * 0.683) break; }
    return { key, pieces: Math.round([...perBrand.values()].reduce((a, b) => a + b, 0)), brands: perBrand.size, bias: average((m) => m.off), typical, promised: average((m) => m.sd), inside: average((m) => (Math.abs(m.off) <= m.sd ? 1 : 0)) };
  }).sort((a, b) => a.key.localeCompare(b.key));
}
