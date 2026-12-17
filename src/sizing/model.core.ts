import { categoryField, type CategoryId } from '@/domain/categories';
import type { Landmark, Method, Reliability } from '@/engine/types';
import { ANY_SIZE_SD, ASSUMED_LETTERS, CHART_SD, COPIED_CHART_SD, INSEAM_ROOM, LENGTHS, REFERENCE, SHOP_CHART_SD, TAPE, TAPE_DOUBT, WIDE_MODELS, type Factor } from './model.assumed';
import { bodyIn, brandKey, chartBook, type Chart, type Open, type Picked } from './model.charts';
import { kindOf, scaleFactor, type Kind, type Sleeves } from './model.kinds';
import { neckOfChest, onLegs, readLabels, type Label } from './model.labels';
import { solver } from './model.math';
import type { Expected, FitSigns, Guess } from './types';

/** One measurement of one garment, as the samples and the assumptions together give it. All in cm, flat. */
export interface Line {
  /** On a regular cut for the reference body, and how sure that is. */
  at: number; atSd: number;
  /** More for each cm of chest or trouser waist. `perSd` is how much that differs between brands. */
  per: number; perSd: number;
  /** How far a brand is from the others when only the label is known, how far when its size chart is known, and how far a piece is from the rest of its brand. */
  brand: number; brandChart: number; piece: number;
  /** How far one size is off the even step from its neighbor. */
  step: number;
  /** How much further worn pieces are from each other than new ones. */
  worn: number;
  /** What a cut or kind adds, and how sure that is. */
  add: Partial<Record<Factor, [number, number]>>;
  /** What it stands on. No pieces means that it is an assumption. */
  pieces: number; brands: number;
}
/** What a brand does differently from the others, in the pieces that were seen of it. */
export interface House { add: number; per: number; /** How far its pieces are from each other. */ spread: number; pieces: number }
export interface Learned {
  /** The chest and the trouser waist a letter is cut for, and how many brands' charts say so. */
  letters: Record<'chest' | 'waist', Record<string, [cm: number, sd: number, brands: number]>>;
  /** How much of the difference between a brand's own chart and the usual one shows in its clothes. */
  heed: Record<'chest' | 'waist', number>;
  lines: Record<CategoryId, Record<string, Line>>;
  /** How measurements go together, from -1 to 1. */
  together: Record<CategoryId, { fields: string[]; r: number[][] }>;
  houses: Record<string, Partial<Record<CategoryId, Record<string, House>>>>;
  /** Stores whose pieces were worn. */
  usedStores: string[];
  /**
   * What the errors have to be multiplied with, so that two thirds of the true numbers really are inside. Found by leaving brands out.
   * By where a guess comes from (`sizes` is a size worked out from another, `fields` a field from another), then garment, then field, with `all` for the rest.
   */
  trust: Partial<Record<Trusted, Record<string, number>>>;
}
export type Trusted = 'label' | 'body_chart' | 'garment_chart' | 'fields' | 'sizes';

export interface Measured { cm: number; landmark: Landmark; method: Method; reliability: Reliability }
export interface ModelPiece {
  brand: string; store: string; category: CategoryId; sizes: string[]; signs: FitSigns;
  /** The name of the piece. Models, coats and long sleeves are told by it, and by nothing else. */
  title: string;
  /** Numbers of this very piece, by size and field, flat, in cm. */
  measured: Record<string, Partial<Record<string, Measured>>>;
  /** The store's "to fit" rows for this piece. */
  bodyRanges: { size: string; measure: string; minCm: number; maxCm: number }[];
  /** When something better than the name says it. */
  sleeves?: Sleeves;
  /** The store's words about the fit. Only an inseam is read from them, the rest is in `signs`. */
  text?: string;
  /** Worn before. Left out, the store decides. */
  used?: boolean;
}

type From = Guess['from'];
interface Prior { mean: number; /** Between brands, and between pieces of one brand. */ u: number; v: number; from: From; why: string }
/** Something known about one field of one size: how far it is from the prior, and the error of that. */
interface Seen { field: number; off: number; sd: number; /** Too well known to be a slip, however far off. Some brands are twenty centimeters wider than the rest. */ firm?: boolean }
const INCH = 2.54;
const square = (n: number) => n * n;
const root = Math.sqrt;
const SLEEVE_FIELDS = new Set(['sleeveLength', 'sleeveOpening', 'upperSleeve', 'cuff']);
const CUT_FACTORS = new Set<Factor>(['skinny', 'slim', 'relaxed', 'oversized', 'unsaid']);
const NOUN: Record<CategoryId, string> = { tshirt: 'T-shirt', polo: 'polo', shirt: 'shirt', knitwear: 'knit', jacket: 'jacket', trousers: 'trousers', jeans: 'jeans', shorts: 'shorts' };
/** `Levi's` already ends like that. */
const possessive = (brand: string) => (/['’]s$/i.test(brand) ? brand : `${brand}’s`);
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** Beyond this many errors a number is taken for a slip, and the other fields do not follow it any further. */
const SLIP = 3;

/** Where a letter stands when nobody has charted it. */
function bodyOf(label: Label, part: 'chest' | 'waist', learned: Learned): { cm: number; sd: number } {
  if (label.cm !== null) return { cm: label.cm, sd: label.unsure };
  const known = label.letters.map((l) => learned.letters[part][l]?.[0] ?? ASSUMED_LETTERS[part][l] ?? REFERENCE[part]);
  return { cm: known.reduce((a, b) => a + b, 0) / known.length, sd: label.unsure };
}

/** Everything about a piece but its own numbers. Many pieces share it: the same brand, garment, cut and sizes. */
interface Frame {
  bodies: Body[];
  /** The usual number, by field and size, before anything is known of the brand. */
  base: number[][];
  /** By size and field, with what is known of the brand. Null for a field that this piece does not have. */
  prior: (Prior | null)[][];
}
interface Body { size: string; label: Label | null; x: number; sd: number; chart: 'brand' | 'store' | null }
type Points = { x: number; off: number; half: number }[];
interface Told { points: Points; sd: number; why: string; firm: boolean }

/** What is said at some sizes, for a body of `x`. Between two sizes it is spread evenly, beyond the last one it stays. */
function along(points: Points, x: number): { off: number; half: number; away: number } {
  let below: Points[number] | null = null, above: Points[number] | null = null;
  for (const p of points) {
    if (p.x <= x && (!below || p.x > below.x)) below = p;
    if (p.x >= x && (!above || p.x < above.x)) above = p;
  }
  if (below && above && below.x !== above.x) return { off: below.off + ((above.off - below.off) * (x - below.x)) / (above.x - below.x), half: Math.max(below.half, above.half), away: Math.min(x - below.x, above.x - x) };
  const p = (below ?? above)!;
  return { off: p.off, half: p.half, away: Math.abs(x - p.x) };
}
/** Remembers what was worked out, for about as many pieces as one search has. */
function remembered<T>(most = 4000): (key: string, work: () => T) => T {
  const all = new Map<string, T>();
  return (key, work) => {
    const before = all.get(key);
    if (before !== undefined) return before;
    if (all.size >= most) all.clear();
    const now = work();
    all.set(key, now);
    return now;
  };
}

/** Moves all fields of one size by what is known of some of them. `spread` is how far each can be from its prior, `shared` what they all do when the size itself is unsure. */
function follow(r: number[][], seen: Seen[], spread: number[], shared: number[]): { move(f: number): number; left(f: number): number } {
  const cov = (a: number, b: number) => r[a]![b]! * spread[a]! * spread[b]! + shared[a]! * shared[b]!;
  const solve = solver(seen.map((s, i) => seen.map((t, j) => cov(s.field, t.field) + (i === j ? square(s.sd) : 0))));
  const weights = solve(seen.map((s) => { if (s.firm) return s.off; const most = SLIP * root(cov(s.field, s.field) + square(s.sd)); return Math.max(-most, Math.min(most, s.off)); }));
  return {
    move: (f) => { let m = 0; for (let i = 0; i < seen.length; i++) m += cov(f, seen[i]!.field) * weights[i]!; return m; },
    left: (f) => { const c = seen.map((s) => cov(f, s.field)); const w = solve(c); let v = cov(f, f); for (let i = 0; i < c.length; i++) v -= c[i]! * w[i]!; return root(Math.max(0, v)); },
  };
}

/** Pieces that have everything in common get the same answer, the very same object. Read it, do not write into it. */
export function makeModel(learned: Learned, charts: readonly Chart[], book = chartBook(charts)): (piece: ModelPiece) => Map<string, Expected> {
  const houses = new Map(Object.entries(learned.houses));
  const usedStores = new Set(learned.usedStores);
  const worn = (piece: ModelPiece) => piece.used ?? usedStores.has(piece.store);
  /** In the order of the garment's fields, worked out once. */
  const trusts = new Map<string, number[]>();
  const trust = (from: Trusted, category: CategoryId): number[] => {
    const key = `${from} ${category}`;
    let all = trusts.get(key);
    if (!all) { const t = learned.trust[from]; trusts.set(key, (all = learned.together[category].fields.map((f) => t?.[`${category} ${f}`] ?? t?.[category] ?? t?.all ?? 1))); }
    return all;
  };
  const labelsOf = remembered<Map<string, Label | null>>(), frames = remembered<Frame>(), answers = remembered<Map<string, Expected>>();

  /** What cut and kind add to the usual number, with the error of that squared. */
  const adds = (line: Line, factors: Factor[], scale: Factor | null): [cm: number, var_: number] => {
    let cm = 0, v = 0;
    for (const f of factors) { const a = line.add[f]; if (a) { cm += a[0]; v += a[1] * a[1]; } }
    const a = scale && line.add[scale];
    return a ? [cm + a[0], v + a[1] * a[1]] : [cm, v];
  };

  /** What a garment chart says about a field, as a difference from the usual number. `factors` is the cut that the chart is for. */
  function told(o: Open, field: string, line: Line, category: CategoryId, part: 'chest' | 'waist', bodies: Body[], factors: Factor[]): Points | null {
    const usual = (x: number, label: Label | null) => line.at + line.per * (x - REFERENCE[part]) + adds(line, factors, scaleFactor(category, label))[0];
    const points: Points = [];
    for (const b of bodies) { const n = o.find(b.size, b.label)?.[field]; if (n) points.push({ x: b.x, off: n[0] - usual(b.x, b.label), half: n[1] }); }
    // None of the piece's labels is on the chart: then its own labels place it.
    if (!points.length) for (const { label, is } of o.rows) { const n = is[field]; if (n && label) { const { cm: x } = bodyOf(label, part, learned); points.push({ x, off: n[0] - usual(x, label), half: n[1] }); } }
    // Long sleeves on the chart of a tee with short ones are another piece.
    return points.length && !(field === 'sleeveLength' && Math.abs(points[0]!.off) > 15) ? points : null;
  }

  function frameOf(piece: ModelPiece, sizes: string[], labels: Map<string, Label | null>, kind: Kind, charted: Picked): Frame {
    const { category, signs } = piece;
    const lines = learned.lines[category];
    const { fields, r } = learned.together[category];
    const part = onLegs(category) ? 'waist' : 'chest';
    const { factors, sleeves } = kind;
    const used = worn(piece);
    const whose = possessive(piece.brand.trim() || 'the brand');
    const cut = signs.fit ? `${signs.fit} ` : '';
    const room = onLegs(category) ? `the usual room of ${cut}${NOUN[category]}` : `the usual room of ${/^o/.test(cut) ? 'an' : 'a'} ${cut}${NOUN[category]}`;

    // The body each size is cut for: by the store's rows for this piece, the brand's chart, and what the label means everywhere.
    const own = new Map<string, number>();
    if (piece.bodyRanges.length) {
      const read = readLabels(category, piece.bodyRanges.map((b) => b.size));
      for (const b of piece.bodyRanges) if (b.measure === part) for (const key of [`= ${b.size.trim().toLowerCase()}`, read.get(b.size)?.key]) if (key) own.set(key, (b.minCm + b.maxCm) / 2);
    }
    const bodies = sizes.map((size): Body => {
      const label = labels.get(size) ?? null;
      const usual = label ? bodyOf(label, part, learned) : null;
      let cm: number | null = own.get(`= ${size.trim().toLowerCase()}`) ?? (label ? own.get(label.key) : undefined) ?? null;
      let chart: Body['chart'] = cm === null ? null : 'store';
      let doubt = 0;
      for (const c of cm === null ? charted.body : []) {
        const row = c.find(size, label);
        cm = row && bodyIn(category, row);
        if (cm !== null) { chart = 'brand'; doubt = !c.chart.stores ? 0 : c.chart.stores.includes(piece.store) ? SHOP_CHART_SD : COPIED_CHART_SD; break; }
      }
      const x = usual && cm !== null ? usual.cm + learned.heed[part] * (cm - usual.cm) : (cm ?? usual?.cm ?? REFERENCE[part]);
      return { size, label, x, sd: cm !== null ? doubt : (usual?.sd ?? ANY_SIZE_SD), chart };
    });
    const added = fields.map((field) => bodies.map((b) => (lines[field] ? adds(lines[field], factors, scaleFactor(category, b.label)) : ([0, 0] as [number, number]))));
    const base = fields.map((field, f) => bodies.map((b, i) => (lines[field] ? lines[field].at + lines[field].per * (b.x - REFERENCE[part]) + added[f]![i]![0] : 0)));
    const usable = fields.map((field) => !!lines[field] && !(SLEEVE_FIELDS.has(field) && (sleeves === 'none' || sleeves === 'unknown')));

    /** The brand's own way, from its charts or else from its other pieces. */
    const house = houses.get(brandKey(piece.brand))?.[category];
    const others = `What ${whose} other pieces like this measure`;
    const way = fields.map((field, f): Told | null => {
      const line = lines[field];
      if (!usable[f] || !line) return null;
      for (const c of [...charted.cut, ...charted.any]) {
        // Of a wide pair the brand's usual chart knows nothing but the waist.
        if (factors.includes('wide') && field !== 'trouserWaistband' && !(c.chart.names ?? []).some((n) => /wide|baggy|barrel|balloon|flare/.test(n)) && !c.chart.cuts?.some((x) => x === 'relaxed' || x === 'oversized')) continue;
        const points = told(c, field, line, category, part, bodies, factors);
        if (points) return c.chart.pieces ? { points, sd: (house?.[field]?.spread ?? line.piece) / root(c.chart.pieces) + 0.2, why: others, firm: c.chart.pieces > 1 } : { points, sd: CHART_SD, why: `${whose} garment chart`, firm: true };
      }
      const h = house?.[field];
      if (h) return { points: bodies.map((b) => ({ x: b.x, off: h.add + h.per * (b.x - REFERENCE[part]), half: 0 })), sd: h.spread / root(h.pieces) + 0.2, why: others, firm: h.pieces > 2 };
      for (const c of charted.other) {
        const theirs = c.chart.cuts![0]!;
        const points = told(c, field, line, category, part, bodies, [...(theirs === 'regular' ? [] : [theirs]), ...factors.filter((x) => !CUT_FACTORS.has(x))]);
        if (points) return { points, sd: root(square(CHART_SD) + square(line.add[theirs as Factor]?.[1] ?? 0.5)), why: `${whose} garment chart for another cut`, firm: true };
      }
      return null;
    });

    const prior = bodies.map((b, i): (Prior | null)[] => {
      const [from, why]: [From, string] = b.chart ? ['body_chart', `${b.chart === 'store' ? 'The store’s size chart' : `${whose} size chart`}, with ${room}`]
        : ['label', b.label ? `What ${b.size} usually means, with ${room}` : `With ${room}, because the size is not known`];
      const row = fields.map((field, f): Prior | null => {
        const line = lines[field];
        if (!usable[f] || !line) return null;
        const more = used ? line.worn : 1;
        return { mean: base[f]![i]!, u: root(square((b.chart ? line.brandChart : line.brand) * more) + square(line.atSd) + added[f]![i]![1] + square(line.perSd * (b.x - REFERENCE[part]))), v: (house?.[field]?.spread ?? line.piece) * more, from, why };
      });
      const seen: Seen[] = [];
      way.forEach((t, f) => { if (t && row[f]) { const { off, half, away } = along(t.points, b.x); seen.push({ field: f, off, sd: root(square(t.sd) + square(half * TOLERANCE) + square(lines[fields[f]!]!.perSd * away)), firm: t.firm }); } });
      if (!seen.length) return row;
      const by = follow(r, seen, row.map((p) => p?.u ?? 0), fields.map(() => 0));
      return row.map((p, f) => {
        if (!p) return null;
        const u = by.left(f);
        return { ...p, mean: p.mean + by.move(f), u, ...(way[f] ? { from: 'garment_chart' as const, why: way[f].why } : u < 0.75 * p.u ? { from: 'garment_chart' as const, why: `Worked out from how ${piece.brand.trim() || 'the brand'} cuts the rest of it` } : {}) };
      });
    });
    return { bodies, base, prior };
  }

  function answer(piece: ModelPiece, { bodies, base, prior }: Frame, charted: Picked, factors: Factor[]): Map<string, Expected> {
    const { category } = piece;
    const lines = learned.lines[category];
    const { fields, r } = learned.together[category];
    const part = onLegs(category) ? 'waist' : 'chest';
    const whose = possessive(piece.brand.trim() || 'the brand');
    const out = new Map<string, Expected>();
    const real = (m: Measured): boolean => m.landmark !== 'different' && m.reliability !== 'retailer_generic';
    const given = Object.keys(piece.measured).length > 0;
    const offsets = fields.map((field, f): Points => (given ? bodies.flatMap((b, i) => { const m = piece.measured[b.size]?.[field]; return m && real(m) ? [{ x: b.x, off: m.cm - base[f]![i]!, half: 0 }] : []; }) : []));
    /** A worn piece is no longer what the chart says. It has shrunk, or somebody took up the legs. */
    const since = (field: string, line: Line) => (worn(piece) ? square(line.piece * (field === 'inseam' ? 1.5 : 1)) : 0);
    const model = charted.model.length ? fields.map((field, f): { points: Points; sd: number } | null => {
      const line = lines[field];
      if (line && prior[0]?.[f]) for (const c of charted.model) { const points = told(c, field, line, category, part, bodies, factors); if (points) return { points, sd: MODEL_CHART_SD * (c.chart.pieces ? 1.3 : 1) }; }
      return null;
    }) : null;

    bodies.forEach((b, i) => {
      const known: Expected = {};
      out.set(b.size, known);
      // `TIR` or `One size` says nothing about how large a piece is. Without one measurement there is nothing to go on.
      if (!given && !b.label && !b.chart) return;
      const row = prior[i]!;
      const here = piece.measured[b.size];
      const seen: Seen[] = [];
      const names: string[] = [];
      for (let f = 0; (given || model) && f < fields.length; f++) {
        const field = fields[f]!;
        const line = lines[field];
        if (!line) continue;
        const usual = base[f]![i]!;
        const mean = row[f]?.mean ?? usual;
        const m = here?.[field] ?? (field === 'inseam' ? inseamFrom(here) : undefined), printed = model?.[f];
        const guess = (cm: number, sd: number, from: From, why: string) => { if (categoryField(category, field)) known[field] = { cm, sd, from, why }; seen.push({ field: f, off: cm - mean, sd }); };
        if (m && !here?.[field]) {
          guess(m.cm, INSEAM_SD, 'derived', 'Worked out from this piece’s full length and front rise');
          names.push(labelOf(category, field));
        } else if (m && real(m)) {
          guess(m.cm, tapeError(m), 'piece', m.reliability === 'owner_measured' ? 'Your own tape' : 'Measured on this piece');
          names.push(labelOf(category, field));
        } else if (offsets[f]!.length) {
          const { off, away } = along(offsets[f]!, b.x);
          guess(usual + off, root(square(TAPE.similar) + square(line.step) + square(line.perSd * away)) * trust('sizes', category)[f]!, 'derived', 'Worked out from this piece’s other sizes');
          names.push(labelOf(category, field));
        } else if (m && m.landmark !== 'different') {
          // A number that the store prints on every piece says how the brand cuts, not how this one came out.
          guess(m.cm, root(square(tapeError(m)) + square(line.piece)), 'garment_chart', `${whose} garment chart`);
        } else if (printed) {
          const { off, half, away } = along(printed.points, b.x);
          guess(usual + off, root(square(printed.sd) + since(field, line) + square(half * TOLERANCE) + square(line.perSd * away) + (away ? square(line.step) : 0)), 'garment_chart', `${whose} garment chart for this model`);
        } else if (m) {
          // Taken between other points. A sleeve from the center of the back has half of the shoulders in it.
          const s = here?.shoulder, k = fields.indexOf('shoulder');
          const half = field !== 'sleeveLength' ? 0 : (s && real(s) ? s.cm : (row[k]?.mean ?? 0)) / 2;
          seen.push({ field: f, off: m.cm - half - mean, sd: root(square(TAPE.different) + (half && !(s && real(s)) ? square((row[k]?.u ?? 0) / 2) : 0)) });
          names.push(labelOf(category, field));
        }
      }

      const shared = fields.map((field) => (lines[field] ? lines[field].per * b.sd : 0));
      const spread = row.map((p) => (p ? root(square(p.u) + square(p.v)) : 0));
      const by = seen.length ? follow(r, seen, spread, shared) : null;
      const why = names.length ? `Worked out from this piece’s ${listed(names.slice(0, 3))}` : `Worked out from ${whose} garment chart for this model`;
      const [byFields, byCharts] = [trust('fields', category), trust('garment_chart', category)];
      const otherwise = trust(b.chart ? 'body_chart' : 'label', category);
      for (let f = 0; f < fields.length; f++) {
        const field = fields[f]!;
        const p = row[f];
        if (!p || known[field] || !categoryField(category, field)) continue;
        const before = root(square(spread[f]!) + square(shared[f]!));
        const sd = by ? by.left(f) : before;
        const moved = sd < 0.85 * before;
        const from: From = moved ? (names.length ? 'derived' : 'garment_chart') : p.from;
        known[field] = { cm: p.mean + (by ? by.move(f) : 0), sd: sd * (from === 'derived' ? byFields : from === 'garment_chart' ? byCharts : otherwise)[f]!, from, why: moved ? why : p.why };
      }
      byLabel(known, b.label, piece, b.x, !!model?.[fields.indexOf('inseam')]);
      // A measurement that the model knows nothing about is still a measurement.
      if (here) for (const [field, m] of Object.entries(here)) if (m && real(m) && !known[field] && categoryField(category, field)) known[field] = { cm: m.cm, sd: tapeError(m), from: 'piece', why: 'Measured on this piece' };
    });
    return out;
  }

  return function expectedFor(piece) {
    const { category, signs } = piece;
    const given = Object.keys(piece.measured);
    const sizes = given.length ? [...new Set([...piece.sizes, ...given])] : piece.sizes;
    if (!sizes.length) return new Map();
    const written = sizes.join('|');
    const labels = labelsOf(`${category}|${written}`, () => readLabels(category, sizes));
    const kind = kindOf(category, piece.title, signs, piece.sleeves);
    if (worn(piece)) kind.factors.push('used');
    if (!kind.factors.includes('wide') && WIDE_MODELS[brandKey(piece.brand)]?.test(piece.title)) kind.factors.push('wide');
    const charted = book.pick(piece.brand, piece.store, category, piece.title, signs, kind.sleeves, sizes, labels);
    const own = piece.bodyRanges.length ? piece.bodyRanges.map((b) => `${b.size} ${b.measure} ${b.minCm} ${b.maxCm}`).join() : '';
    const key = `${piece.brand}|${piece.store}|${category}|${signs.fit}|${kind.factors.join()}|${kind.sleeves}|${charted.key}|${own}|${written}`;
    const work = () => answer(piece, frames(key, () => frameOf(piece, sizes, labels, kind, charted)), charted, kind.factors);
    return given.length ? work() : answers(`${key}|${inchesIn(piece)}|${labelIn(piece)}`, work);
  };

  /** What the label itself says about the collar, the inseam and the length. */
  function byLabel(known: Expected, label: Label | null, piece: ModelPiece, chest: number, table: boolean): void {
    const says = (field: string, cm: number, sd: number, from: From, why: string) => { const g = known[field]; if (g && g.from !== 'piece' && (g.sd > sd || (field === 'inseam' && g.from === 'garment_chart'))) known[field] = { cm, sd, from, why }; };
    if (onLegs(piece.category)) {
      // The label of this very pair knows better than any chart. One inseam for all sizes does not know better than the maker's table for this model.
      const [own, named] = [label?.secondCm ?? (labelIn(piece) ?? 0) * INCH, inchesIn(piece)];
      if (own) says('inseam', own, 1.3, 'label', 'The label gives the inseam');
      else if (named && !table) says('inseam', named * INCH, 1.5, 'derived', 'The store names the inseam');
    }
    if (!label) return;
    if (label.neckCm !== null) says('neck', label.neckCm, 0.7, 'label', 'The label is the collar');
    else if (known.neck && known.neck.from === 'label') known.neck = { ...known.neck, cm: known.neck.cm * 0.5 + (neckOfChest(chest) + 0.8) * 0.5 };
    const longer = label.length && LENGTHS[label.length];
    if (!longer) return;
    for (const [field, add] of [['sleeveLength', longer.sleeve], ['backLength', longer.body], ['frontLength', longer.body], ['inseam', longer.inseam]] as const) {
      const g = known[field];
      if (g && g.from !== 'piece' && !(field === 'inseam' && label.secondCm !== null)) known[field] = { ...g, cm: g.cm + add, sd: root(square(g.sd) + square(longer.sd)) };
    }
  }
}

const INCHES = '(\\d{1,2}(?:\\.\\d+)?)( 1/2| ½|½)?[ -]?(?:"|”|″|\'\'|’’|in(?:ch)?(?:es)?\\b)';
const IN_NAME = new RegExp(`\\b${INCHES}`, 'i');
/** In a longer text, inches can be about anything, so `inseam` has to stand beside them. */
const IN_TEXT = new RegExp(`\\b${INCHES}[ -]+inseam|\\binseam(?: is| of|:)? ?${INCHES}`, 'gi');
/** The inseam in a name such as `7" Trail Short`, or in the store's words. Two different ones in a text say nothing about a size. */
function inchesIn({ category, title, text }: ModelPiece): number | null {
  if (!onLegs(category)) return null;
  const fits = (n: number) => (category === 'shorts' ? n >= 3 && n <= 13 : n >= 24 && n <= 38);
  const read = (whole: string | undefined, half: string | undefined) => Number(whole) + (half ? 0.5 : 0);
  const name = IN_NAME.exec(title);
  if (name && fits(read(name[1], name[2]))) return read(name[1], name[2]);
  const said = new Set(text && /inseam/i.test(text) ? [...text.matchAll(IN_TEXT)].map((m) => read(m[1] ?? m[3], m[1] ? m[2] : m[4])) : []);
  const [one] = said;
  return said.size === 1 && fits(one!) ? one! : null;
}
/** `Selvedge Jeans (31W x 27L)`: one pair with its label in the name. */
function labelIn({ category, title }: ModelPiece): number | null {
  return onLegs(category) ? Number(/\b\d{2} ?W ?[x×/,]? ?L? ?(\d{2}) ?L\b/i.exec(title)?.[1] ?? 0) || null : null;
}
/** Not 1.4 as in the pieces it comes from, because other brands may measure the rise another way. */
const INSEAM_SD = 2.2;
function inseamFrom(here: Partial<Record<string, Measured>> | undefined): Measured | undefined {
  const side = here?.outseam, rise = here?.frontRise;
  return side && rise && side.landmark !== 'different' && rise.landmark !== 'different' && side.reliability !== 'retailer_generic' ? { ...side, cm: side.cm - rise.cm + INSEAM_ROOM } : undefined;
}
/** A chart of this very model against the piece itself: what makers allow themselves. */
const MODEL_CHART_SD = 1;
/** A printed range is what the maker lets pass. This share of half of it is one error. */
const TOLERANCE = 0.6;
function tapeError(m: Measured): number {
  const sd = m.landmark === 'same' ? TAPE.same : m.landmark === 'similar' ? TAPE.similar : TAPE.unknown;
  return m.method === 'unstated' || m.method === 'stretched' || m.reliability === 'manual' ? sd * TAPE_DOUBT : sd;
}
const labelOf = (category: CategoryId, field: string): string => (categoryField(category, field)?.label ?? (field === 'frontLength' ? 'front length' : field === 'backLength' ? 'back length' : field)).toLowerCase();
