import { CATEGORY_IDS, type CategoryId } from '@/domain/categories';
import { ADDS, ASSUMED, ASSUMED_LETTERS, A_LITTLE, FACTORS, LETTER_SD, OTHERWISE, REFERENCE, TOGETHER, type Factor } from './model.assumed';
import { bodyIn, brandKey, chartBook, type Chart } from './model.charts';
import type { House, Learned, Line } from './model.core';
import { kindOf, scaleFactor, type Sleeves } from './model.kinds';
import { LETTERS, onLegs, readLabels, type Label } from './model.labels';
import { mean, median, possible, solver, sum } from './model.math';
import type { FitSigns } from './types';

/**
 * Turns measured pieces into the numbers of `model.generated.ts`. It runs when the model is built, never in a search.
 * Every number starts at its assumption and moves toward the pieces. A brand counts as one voice, however many pieces of it there are.
 */
export interface Sample { brand: string; store: string; category: CategoryId; title: string; signs: FitSigns; sleeves?: Sleeves; /** Worn before it was measured. */ used?: boolean; /** A brand's printed chart, which is as good as one of its pieces. */ printed?: boolean; sizes: { size: string; is: Record<string, number> }[] }

const square = (n: number) => n * n;
/** So many brands, or pieces, an assumption about a spread is worth. */
const [BRANDS_WORTH, PIECES_WORTH] = [4, 6];
interface Seen { brand: string; factors: Factor[]; used: boolean; sizes: { x: number; is: Record<string, number> }[]; sample: Sample }

/** What a letter is cut for, from the body charts. Every brand has one voice for each letter. */
export function learnLetters(charts: readonly Chart[]): Learned['letters'] {
  const part = (legs: boolean): Record<string, [number, number, number]> => {
    const said = new Map<string, Map<string, number[]>>();
    const garment: CategoryId = legs ? 'trousers' : 'tshirt';
    for (const c of charts) {
      if (c.of !== 'body' || !c.garments.some((g) => onLegs(g) === legs)) continue;
      const labels = readLabels(garment, c.sizes.flatMap(([size, also]) => [size, ...also]));
      for (const [size, also, is] of c.sizes) {
        const cm = bodyIn(garment, is);
        const letter = [size, ...also].map((s) => labels.get(s)).find((l) => l?.scale === 'letter' && l.letters.length === 1)?.letters[0];
        if (cm === null || !letter) continue;
        const of = said.get(letter) ?? new Map<string, number[]>();
        of.set(c.brands[0]!, [...(of.get(c.brands[0]!) ?? []), cm]);
        said.set(letter, of);
      }
    }
    const assumed = ASSUMED_LETTERS[legs ? 'waist' : 'chest'];
    const rows = LETTERS.map((letter): [string, number, number, number] => {
      const voices = [...(said.get(letter)?.values() ?? [])].map(mean);
      const n = voices.length;
      // The middle and not the mean, because a vanity size or a misread chart pulls at a mean.
      const cm = n ? (median(voices) * n + assumed[letter]! * 2) / (n + 2) : assumed[letter]!;
      return [letter, cm, Math.sqrt((sum(voices.map((v) => square(v - cm))) + 2 * square(LETTER_SD)) / (n + 2)), n];
    });
    // A size that few have charted must not end up below the size before it.
    for (let i = rows.findIndex(([l]) => l === 'M') + 1; i < rows.length; i++) rows[i]![1] = Math.max(rows[i]![1], rows[i - 1]![1] + 3);
    for (let i = rows.findIndex(([l]) => l === 'M') - 1; i >= 0; i--) rows[i]![1] = Math.min(rows[i]![1], rows[i + 1]![1] - 3);
    return Object.fromEntries(rows.map(([l, cm, sd, n]) => [l, [cm, sd, n]]));
  };
  return { chest: part(false), waist: part(true) };
}

const bodyOf = (label: Label, part: 'chest' | 'waist', letters: Learned['letters']): number => label.cm ?? mean(label.letters.map((l) => letters[part][l]![0]));

/** Two of three shirts with short sleeves do not say so in their name. What was measured does: hardly any sleeve ends between 35 and 45 cm. */
function measuredSleeves(s: Sample): Sleeves | undefined {
  const at = s.sizes.flatMap((x) => x.is.sleeveLength ?? []);
  return onLegs(s.category) || !at.length ? undefined : mean(at) > 40 ? 'long' : 'short';
}
const opened = new WeakMap<Sample, { labels: Map<string, Label | null>; factors: Factor[] }>();
function see(samples: readonly Sample[], category: CategoryId, letters: Learned['letters']): Seen[] {
  const part = onLegs(category) ? 'waist' : 'chest';
  return samples.filter((s) => s.category === category).flatMap((sample): Seen[] => {
    let read = opened.get(sample);
    if (!read) opened.set(sample, (read = { labels: readLabels(category, sample.sizes.map((s) => s.size)), factors: kindOf(category, sample.title, sample.signs, sample.sleeves ?? measuredSleeves(sample)).factors }));
    const { labels, factors } = read;
    const sizes = sample.sizes.flatMap(({ size, is }) => { const l = labels.get(size); return l && l.unsure < 5 ? [{ x: bodyOf(l, part, letters), is }] : []; });
    const scale = scaleFactor(category, [...labels.values()].find(Boolean) ?? null);
    if (!sizes.length) return [];
    return [{ brand: brandKey(sample.brand || sample.store), factors: [...factors, ...(scale ? [scale] : []), ...(sample.used ? ['used' as const] : [])], used: !!sample.used, sizes, sample }];
  });
}

/** How much a measurement grows with the size, by brand, and how even the steps are. */
function growth(seen: Seen[], field: string, start: number): { per: number; perSd: number; step: number; byBrand: Map<string, { per: number; n: number }> } {
  const brands = new Map<string, { xy: number; xx: number; n: number }>();
  const uneven: number[] = [];
  for (const p of seen) {
    const at = p.sizes.filter((s) => s.is[field] !== undefined);
    if (at.length < 2) continue;
    const [mx, my] = [mean(at.map((s) => s.x)), mean(at.map((s) => s.is[field]!))];
    const xy = sum(at.map((s) => (s.x - mx) * (s.is[field]! - my))), xx = sum(at.map((s) => square(s.x - mx)));
    if (xx < 4 || Math.abs(xy / xx - start) > 0.6) continue;
    const b = brands.get(p.brand) ?? { xy: 0, xx: 0, n: 0 };
    brands.set(p.brand, { xy: b.xy + xy, xx: b.xx + xx, n: b.n + 1 });
    if (at.length > 2) uneven.push(Math.sqrt(sum(at.map((s) => square(s.is[field]! - my - (xy / xx) * (s.x - mx)))) / (at.length - 2)));
  }
  const byBrand = new Map([...brands].map(([b, v]) => [b, { per: v.xy / v.xx, n: v.n }]));
  const voices = [...byBrand.values()].map((v) => v.per);
  const per = (sum(voices) + start * 2) / (voices.length + 2);
  return { per, perSd: Math.sqrt((sum(voices.map((v) => square(v - per))) + BRANDS_WORTH * square(0.07)) / (voices.length + BRANDS_WORTH)), step: (sum(uneven) + 0.5 * PIECES_WORTH) / (uneven.length + PIECES_WORTH), byBrand };
}

interface Fitted { line: Line; left: Map<Seen, number>; byBrand: Map<string, { per: number; n: number }> }
/** One measurement: its middle, what each cut adds, and how brands and pieces spread around that. */
function fit(all: Seen[], field: string, category: CategoryId): Fitted | null {
  const assumed = ASSUMED[category][field];
  const seen = all.filter((p) => p.sizes.some((s) => s.is[field] !== undefined));
  if (!assumed && (seen.length < 8 || new Set(seen.map((p) => p.brand)).size < 2)) return null;
  const x0 = REFERENCE[onLegs(category) ? 'waist' : 'chest'];
  const start = assumed ?? { at: median(seen.flatMap((p) => p.sizes.flatMap((s) => s.is[field] ?? []))), per: 0.1, sure: 4, brand: 2, piece: 2 };
  const { per, perSd, step, byBrand } = growth(seen, field, start.per);
  const ys = seen.map((p) => mean(p.sizes.flatMap((s) => (s.is[field] === undefined ? [] : [s.is[field]! - per * (s.x - x0)]))));
  const prior = [[start.at, start.sure], ...FACTORS.map((f) => ADDS[field]?.[f] ?? OTHERWISE)] as [number, number][];
  /** Which of the numbers asked for a piece has a part in: the middle, and its factors. */
  const z = seen.map((p) => [0, ...FACTORS.flatMap((f, i) => (p.factors.includes(f) ? [i + 1] : []))]);
  // Worn pieces of a brand are a group of their own. They were washed, taken in and measured by anyone, and say less about what is new.
  const groups = new Map<string, { at: number[]; used: boolean }>();
  seen.forEach((p, i) => { const key = `${p.brand}${p.used ? ' used' : ''}`; const g = groups.get(key) ?? { at: [], used: p.used }; g.at.push(i); groups.set(key, g); });

  const spread = { brand: start.brand, piece: start.piece }, worn = { brand: start.brand * 1.3, piece: start.piece * 1.3 };
  let coef = prior.map(([m]) => m);
  let sds = prior.map(([, sd]) => sd);
  let left = ys;
  for (let round = 0; round < 12; round++) {
    const n = prior.length;
    const a = prior.map(([, sd], i) => prior.map((_, j) => (i === j ? 1 / square(sd) : 0)));
    const b = prior.map(([m, sd]) => m / square(sd));
    const weight = ys.map(() => 1);
    for (const { at, used } of groups.values()) {
      const { brand, piece } = used ? worn : spread;
      const middle = round ? median(at.map((i) => left[i]!)) : 0;
      // A number far from all others of its brand is a slip, and a whole brand far from all others counts less too.
      if (round) for (const i of at) weight[i] = Math.min(1, (2.5 * piece) / Math.max(0.01, Math.abs(left[i]! - middle))) * Math.min(1, (2 * Math.hypot(brand, piece)) / Math.max(0.01, Math.abs(middle)));
      let sw = 0, ysum = 0;
      const zs = prior.map(() => 0);
      const every = 1 / square(piece);
      for (const i of at) {
        const w = weight[i]!;
        sw += w;
        ysum += w * ys[i]!;
        for (const r of z[i]!) { zs[r]! += w; b[r]! += w * ys[i]! * every; for (const c of z[i]!) a[r]![c]! += w * every; }
      }
      // What the pieces of one brand have in common is the brand, and is only heard once.
      const k = every / (square(piece) / square(brand) + sw);
      for (let r = 0; r < n; r++) if (zs[r]) { b[r]! -= k * zs[r]! * ysum; for (let c = 0; c < n; c++) a[r]![c]! -= k * zs[r]! * zs[c]!; }
    }
    const solve = solver(a);
    coef = solve(b);
    sds = prior.map((_, i) => Math.sqrt(solve(prior.map((__, j) => (i === j ? 1 : 0)))[i]!));
    left = ys.map((y, i) => y - sum(z[i]!.map((c) => coef[c]!)));
    for (const [s, used, more] of [[spread, false, 1], [worn, true, 1.3]] as const) spreads(s, [...groups.values()].filter((g) => g.used === used).map((g) => g.at), left, weight, start.brand * more, start.piece * more);
  }
  const add: Line['add'] = {};
  FACTORS.forEach((f, i) => { if (ADDS[field]?.[f] || seen.some((p) => p.factors.includes(f))) add[f] = [coef[i + 1]!, sds[i + 1]!]; });
  const line: Line = {
    at: coef[0]!, atSd: sds[0]!, per, perSd, brand: spread.brand, brandChart: spread.brand, piece: spread.piece, step, worn: Math.max(1, Math.hypot(worn.brand, worn.piece) / Math.hypot(spread.brand, spread.piece)),
    add, pieces: seen.length, brands: new Set(seen.map((p) => p.brand)).size,
  };
  return { line, left: new Map(seen.map((p, i) => [p, left[i]!])), byBrand };
}

/** How far brands are from each other and pieces of one brand from each other, with the assumption as a few more of each. Changes `s`. */
function spreads(s: { brand: number; piece: number }, groups: number[][], left: number[], weight: number[], brand: number, piece: number): void {
  let within = 0, dof = 0;
  const middles: { m: number; n: number }[] = [];
  for (const at of groups) {
    const m = sum(at.map((i) => left[i]! * weight[i]!)) / sum(at.map((i) => weight[i]!));
    middles.push({ m, n: at.length });
    if (at.length < 2) continue;
    // One large brand must not decide alone how different the pieces of a brand are.
    const share = Math.min(1, 40 / (at.length - 1));
    within += share * sum(at.map((i) => square(Math.min(3 * s.piece, Math.abs(left[i]! - m)))));
    dof += share * (at.length - 1);
  }
  s.piece = Math.sqrt((within + PIECES_WORTH * square(piece)) / (dof + PIECES_WORTH));
  const between = sum(middles.map(({ m, n }) => Math.max(0, square(Math.min(3 * Math.hypot(s.brand, s.piece), Math.abs(m))) - square(s.piece) / n)));
  s.brand = Math.sqrt((between + BRANDS_WORTH * square(brand)) / (middles.length + BRANDS_WORTH));
}

/** How measurements go together in the pieces, after the cut is taken off. Each brand counts with the root of its pieces. */
function goTogether(fields: string[], fitted: Map<string, Fitted>): number[][] {
  const assumed = (a: string, b: string) => (a === b ? 1 : (TOGETHER.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2] ?? A_LITTLE));
  const r = fields.map((a) => fields.map((b) => {
    const start = assumed(a, b);
    const [fa, fb] = [fitted.get(a)!, fitted.get(b)!];
    if (a === b) return 1;
    const both = [...fa.left.keys()].filter((p) => fb.left.has(p));
    if (both.length < 3) return start;
    const count = new Map<string, number>();
    for (const p of both) count.set(p.brand, (count.get(p.brand) ?? 0) + 1);
    const z = (f: Fitted, p: Seen) => Math.max(-3, Math.min(3, f.left.get(p)! / (Math.hypot(f.line.brand, f.line.piece) * (p.used ? f.line.worn : 1))));
    const w = both.map((p) => 1 / Math.sqrt(count.get(p.brand)!));
    const xy = sum(both.map((p, i) => w[i]! * z(fa, p) * z(fb, p))), xx = sum(both.map((p, i) => w[i]! * square(z(fa, p)))), yy = sum(both.map((p, i) => w[i]! * square(z(fb, p))));
    const n = square(sum(w)) / sum(w.map(square));
    return (n * (xy / Math.sqrt(xx * yy || 1)) + 10 * start) / (n + 10);
  }));
  let soft = r;
  // Numbers from different pieces can contradict each other. Then all of them are drawn toward nothing until they can be true at once.
  for (let keep = 0.98; !possible(soft); keep *= 0.97) soft = r.map((row, i) => row.map((v, j) => (i === j ? 1 : v * keep)));
  return soft;
}

/** Whether a brand's own size chart says anything about its clothes that the letter alone does not. */
function heeds(part: 'chest' | 'waist', letters: Learned['letters'], charts: readonly Chart[], done: { category: CategoryId; seen: Seen[]; fitted: Map<string, Fitted> }[]): { heed: number; less: number } {
  const book = chartBook(charts);
  const pairs: { d: number; r: number; v: number }[] = [];
  for (const { category, seen, fitted } of done) {
    if ((onLegs(category) ? 'waist' : 'chest') !== part) continue;
    const f = fitted.get(part === 'waist' ? 'trouserWaistband' : 'chest');
    if (!f) continue;
    for (const brand of new Set(seen.map((p) => p.brand))) {
      const mine = seen.filter((p) => p.brand === brand && f.left.has(p) && !p.used);
      const ds = mine.flatMap(({ sample }) => {
        const labels = readLabels(category, sample.sizes.map((s) => s.size));
        const body = book.pick(sample.brand, sample.store, category, sample.title, sample.signs, 'long', [], labels).body[0];
        return body ? sample.sizes.flatMap(({ size }) => { const l = labels.get(size) ?? null; const row = body.find(size, l); const cm = row && bodyIn(category, row); return cm && l ? [cm - bodyOf(l, part, letters)] : []; }) : [];
      });
      if (ds.length) pairs.push({ d: f.line.per * mean(ds), r: mean(mine.map((p) => f.left.get(p)!)), v: square(f.line.brand) + square(f.line.piece) / mine.length });
    }
  }
  const worth = 1 / square(0.35);
  const heed = Math.max(0, Math.min(1, (sum(pairs.map((p) => (p.d * p.r) / p.v)) + 0.5 * worth) / (sum(pairs.map((p) => square(p.d) / p.v)) + worth)));
  const before = sum(pairs.map((p) => square(p.r))), after = sum(pairs.map((p) => square(p.r - heed * p.d)));
  const less = Math.sqrt((pairs.length * (before ? after / before : 1) + 6 * square(0.92)) / (pairs.length + 6));
  return { heed, less: Math.max(0.7, Math.min(1, less)) };
}

/** A printed garment chart is a piece of that brand too. One that was read from a piece among the samples would count twice, and is left out. */
function piecesIn(charts: readonly Chart[], samples: readonly Sample[]): Sample[] {
  const known = new Map<string, Sample[]>();
  for (const s of samples) { const key = `${brandKey(s.brand || s.store)} ${s.category}`; known.set(key, [...(known.get(key) ?? []), s]); }
  return charts.flatMap((c) => {
    if (c.of !== 'garment' || c.pieces || (c.cuts?.length ?? 0) > 1) return [];
    const sizes = c.sizes.map(([size, , is]) => ({ size, is: Object.fromEntries(Object.entries(is).map(([f, [middle]]) => [f, middle])) }));
    return c.garments.flatMap((category): Sample[] => {
      const same = (s: Sample) => s.sizes.some((a) => sizes.some((b) => { const both = Object.keys(a.is).filter((f) => b.is[f] !== undefined); return both.length > 1 && both.every((f) => Math.abs(a.is[f]! - b.is[f]!) < 0.3); }));
      if (known.get(`${c.brands[0]!} ${category}`)?.some(same)) return [];
      return [{ brand: c.brands[0]!, store: c.stores?.[0] ?? '', category, title: (c.names ?? []).join(', '), signs: { fit: c.cuts?.[0] ?? null, cropped: !!c.names?.includes('cropped'), stretch: null, advice: null, heard: [] }, printed: true, sizes }];
    });
  });
}

/** `only` learns a few garments and leaves the others out of the answer, for tests that need no more. */
export function learn(samples: readonly Sample[], charts: readonly Chart[], only: readonly CategoryId[] = CATEGORY_IDS, usedStores: string[] = []): Learned {
  const letters = learnLetters(charts);
  const pieces = [...samples, ...piecesIn(charts, samples)];
  const done = only.map((category) => {
    const seen = see(pieces, category, letters);
    const fields = [...new Set([...Object.keys(ASSUMED[category]), ...seen.flatMap((p) => p.sizes.flatMap((s) => Object.keys(s.is)))])];
    const fitted = new Map(fields.flatMap((f) => { const x = fit(seen, f, category); return x ? [[f, x] as const] : []; }));
    return { category, seen, fitted };
  });
  const heed = { chest: 0.5, waist: 0.5 };
  for (const part of ['chest', 'waist'] as const) {
    const h = heeds(part, letters, charts, done);
    heed[part] = h.heed;
    for (const { category, fitted } of done) if ((onLegs(category) ? 'waist' : 'chest') === part) for (const { line } of fitted.values()) line.brandChart = line.brand * h.less;
  }

  const houses: Learned['houses'] = {};
  for (const { category, seen, fitted } of done) for (const [field, { line, left, byBrand }] of fitted) {
    const of = new Map<string, number[]>();
    for (const p of seen) if (left.has(p) && !p.used) of.set(p.brand, [...(of.get(p.brand) ?? []), left.get(p)!]);
    for (const [brand, offs] of of) {
      const grown = byBrand.get(brand);
      // The middle of the pieces. With few of them the brand's own step from size to size is mostly the usual one.
      const middle = median(offs);
      const spread = Math.sqrt((sum(offs.map((o) => square(Math.min(4 * line.piece, Math.abs(o - middle))))) + PIECES_WORTH * square(line.piece)) / (offs.length - 1 + PIECES_WORTH));
      const house: House = { add: middle, per: grown ? ((grown.per - line.per) * grown.n) / (grown.n + 2) : 0, spread, pieces: offs.length };
      ((houses[brand] ??= {})[category] ??= {})[field] = house;
    }
  }
  return {
    letters, heed, houses, usedStores, trust: {},
    lines: Object.fromEntries(done.map(({ category, fitted }) => [category, Object.fromEntries([...fitted].map(([f, x]) => [f, x.line]))])) as Learned['lines'],
    together: Object.fromEntries(done.map(({ category, fitted }) => { const fields = [...fitted.keys()]; return [category, { fields, r: goTogether(fields, fitted) }]; })) as Learned['together'],
  };
}
