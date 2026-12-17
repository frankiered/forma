import { basisOf, explain, hold, prepare, type Held, type Ready } from './evaluate';
import { knownAt, partsOfPiece, type Part } from './judge';
import { chestOfLetter } from './room';
import { sizeName } from './say';
import { coverageOf, orderingScore, scorable } from './score';
import { PART_LABELS, isOnLegs } from './settings';
import { isCutWide } from './target';
import { SCORED_FIELDS, type EngineContext, type FabricGroup, type GarmentField, type GarmentInput, type ScenarioResult, type ScoredField, type SizeEvaluation } from './types';

export interface RankedSize {
  id: string;
  label: string;
  /** Written the first time someone looks at it, because a long list of pieces only shows the closest size. */
  readonly evaluation: SizeEvaluation;
  /** Ordering number on shared fields, from 0 to 100. The lower of the two when stretch is unknown. Where sizes are ordered by chance, it is that chance. */
  commonScore: number | null;
  /** From numbers of the piece itself. An estimate never counts as a restriction. */
  restricted: 'none' | 'caution' | 'serious';
}
/** Sizes that are so nearly equal that the person should choose, the trimmer first. */
export interface Between {
  /** Two, or more where nothing that is known tells them apart but a length. */
  sizes: string[];
  /** `Between M and L. The M is closer to the body, the L has more room.` */
  text: string;
}
export interface Ranking {
  sizes: RankedSize[];
  unranked: string[];
  /** What every size has a number for, measured or worked out. */
  commonFields: GarmentField[];
  /** How much of what matters was measured on every size, from 0 to 100. */
  commonCoverage: number;
  closest: string | null;
  closestByFabric: Partial<Record<FabricGroup, string>>;
  between: Between | null;
  /** True when the order rests on too few measured numbers to back a strong match. */
  provisional: boolean;
  /** True when the closest size is also worth trying. */
  goodBuy: boolean;
  notes: string[];
}

const FRAME = ['shoulder', 'chest'] as const;
const restriction = (s: ScenarioResult): RankedSize['restricted'] => {
  const frame = s.risks.filter((r) => r.code === 'chest_tight' || r.code === 'shoulder_narrow');
  return frame.some((r) => r.severity === 'serious') ? 'serious' : frame.length ? 'caution' : 'none';
};
const worstOf = (levels: RankedSize['restricted'][]): RankedSize['restricted'] => (levels.includes('serious') ? 'serious' : levels.includes('caution') ? 'caution' : 'none');

/** One size with what is known of it. `evaluation` is made once, when it is needed. */
interface Candidate { g: GarmentInput; parts: Part[]; index: number; /** On everything that is known of it. */ held: Held; /** On what all sizes have a number for. */ common: Held; evaluation: () => SizeEvaluation }
interface Placed { c: Candidate; commonScore: number | null; restricted: RankedSize['restricted']; tier: number; frame: number | null; /** Chance on the shared fields. */ chance: number }

/** Moves a size that restricts the chest or shoulders below every unrestricted size whose chest and shoulders fit at least as well. */
function placeRestricted(list: Placed[]): Placed[] {
  for (const r of list.filter((x) => x.tier === 1 && x.restricted === 'caution').reverse()) {
    const at = list.indexOf(r);
    const last = list.reduce((found, u, i) => (i > at && u.tier === 1 && u.restricted === 'none' && (r.frame === null || (u.frame ?? -1) >= r.frame) ? i : found), -1);
    if (last > at) list.splice(last, 0, ...list.splice(at, 1));
  }
  return list;
}

/** Chances are compared in full percents. Within one, the size that lies nearer to its ranges goes first, also where every size is hopeless. */
const percent = (p: Placed): number => Math.round(p.chance * 100);
const likelier = (a: Placed, b: Placed): number => {
  const far = (p: Placed) => p.c.common.fabrics[0]!.judged.far;
  return percent(b) - percent(a) || far(a) - far(b) || b.chance - a.chance || a.c.index - b.c.index;
};
const chanceOf = (held: Held, fabric?: FabricGroup): number => (fabric ? held.fabrics.find((f) => f.fabric === fabric)?.judged.likelihood : held.likelihood) ?? 0;

/**
 * Tees that were measured well enough, by their score against the trial ranges. One that is cut wide on purpose is left out, because the score would always choose its smallest size.
 * 1. Sizes with no chest or shoulder restriction that are worth trying.
 * 2. Everything else that does not seriously restrict movement.
 * 3. Sizes that seriously restrict the chest or shoulders.
 * A restrictive size also stays below any unrestricted one whose chest and shoulders fit at least as well.
 * A trim waist or hem can therefore never carry it to the top.
 */
function orderByScore(list: Candidate[], common: ScoredField[], { settings }: EngineContext, fabric?: FabricGroup): Placed[] {
  return placeRestricted(list.map((c): Placed => {
    const scenarios = c.evaluation().scenarios.filter((s) => !fabric || s.fabric === fabric);
    const least = (fields: readonly ScoredField[]) => {
      const scores = scenarios.map((s) => orderingScore(c.g, s.fabric, settings, fields)).filter((s): s is number => s !== null);
      return scores.length ? Math.min(...scores) : null;
    };
    const commonScore = least(common);
    const restricted = worstOf(scenarios.map(restriction));
    const tier = restricted === 'serious' ? 2 : restricted === 'none' && (commonScore ?? 0) >= settings.tryFirstScore ? 0 : 1;
    return { c, commonScore, restricted, tier, frame: least(FRAME), chance: chanceOf(c.common, fabric) };
  }).sort((a, b) => a.tier - b.tier || (b.commonScore ?? -1) - (a.commonScore ?? -1) || likelier(a, b)));
}

/** Everything else by the chance that it fits, also where no more than a label is known. */
function orderByChance(list: Candidate[], fabric?: FabricGroup): Placed[] {
  return list.map((c): Placed => {
    const chance = chanceOf(c.common, fabric);
    // Only a number from the piece itself, held against the trial ranges, can say that a size restricts.
    const restricts = c.held.own && c.parts.some((p) => p.vital && p.known?.from === 'measured');
    const restricted = restricts ? worstOf(c.evaluation().scenarios.filter((s) => !fabric || s.fabric === fabric).map(restriction)) : 'none';
    return { c, commonScore: c.common.likelihood === null ? null : Math.round(chance * 1000) / 10, restricted, tier: 0, frame: null, chance };
  }).sort((a, b) => Number(a.commonScore === null) - Number(b.commonScore === null) || likelier(a, b));
}

/** Nearer than this, and the numbers cannot tell two sizes apart. */
const SAME_SCORE = 5;
const SAME_CHANCE = 0.06;
/** Two sizes that both hardly fit are not a choice. */
const WORTH_CHOOSING = 0.3;
/** Widths that differ less than this are the same width. */
const SAME_WIDTH_CM = 0.3;
const named = (list: string[]): string => `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

/** A letter is cut for another chest when it lies two sizes off. */
const OTHER_CHEST_CM = 9;
const forAnotherChest = ({ category, label }: GarmentInput, chest: number | null | undefined): boolean => {
  const meant = isOnLegs(category) ? null : chestOfLetter(label);
  return !!chest && meant !== null && Math.abs(meant - chest) > OTHER_CHEST_CM;
};
/** Where the numbers cannot tell sizes apart, the letters can: an XL that would fit is no advice for someone whom the M or L fits as well. */
function ownLettersFirst(ranked: Placed[], chest: number | null | undefined): Placed[] {
  const near = ranked.filter((r) => ranked[0]!.chance - r.chance <= SAME_CHANCE);
  const own = near.filter((r) => !forAnotherChest(r.c.g, chest));
  return own.length && own.length < near.length ? [...own, ...ranked.filter((r) => !own.includes(r))] : ranked;
}
const sameName = (label: string): string => sizeName(label).toUpperCase();
/** The best size and the ones beside it that the numbers cannot tell from it. */
function nearlyEqual(ranked: Placed[], byScore: boolean, chest: number | null | undefined): Between | null {
  const first = ranked[0]!;
  if (first.chance < WORTH_CHOOSING) return null;
  const near = ranked.filter((r) => r === first || (byScore || !forAnotherChest(r.c.g, chest)) && r.restricted === first.restricted && first.chance - r.chance <= SAME_CHANCE && (!byScore || (first.commonScore ?? 0) - (r.commonScore ?? 0) < SAME_SCORE));
  if (near.length < 2) return null;
  const { verdict } = first.c.evaluation();
  // `Medium` and `M` are one size under two names.
  const names = new Set<string>();
  const equal = near.filter((r) => {
    const name = sameName(r.c.g.label);
    return r.c.evaluation().verdict === verdict && !names.has(name) && !!names.add(name);
  });
  if (verdict === 'skip' || equal.length < 2) return null;
  const main = isOnLegs(first.c.g.category) ? 'trouserWaistband' : 'chest';
  const width = (r: Placed) => knownAt(r.c.g, main)?.cm ?? 0;
  const other = equal.find((r) => Math.abs(width(r) - width(first)) >= SAME_WIDTH_CM);
  const inSize = (list: Placed[]) => list.sort((a, b) => width(a) - width(b) || a.c.index - b.c.index).map((r) => r.c.g);
  if (other) {
    const [trim, wide] = inSize([first, other]) as [GarmentInput, GarmentInput];
    return { sizes: [trim.id, wide.id], text: `Between ${trim.label} and ${wide.label}. The ${trim.label} is closer to the body, the ${wide.label} has more room.` };
  }
  const same = inSize(equal);
  const tall = isOnLegs(first.c.g.category) ? 'inseam' : 'frontLength';
  const lengths = same.map((g) => knownAt(g, tall)?.cm ?? 0);
  const why = Math.max(...lengths) - Math.min(...lengths) > 1 ? 'Only the length differs' : 'Nothing that is known tells them apart';
  return { sizes: same.map((g) => g.id), text: `${same.length === 2 ? 'Between' : 'One of'} ${named(same.map((g) => g.label))}. ${why}, so take the one you usually wear.` };
}

/**
 * Orders the sizes of one piece on what is known of all of them, and names the closest, also where nobody measured anything.
 * For a long list of pieces, make `ready` once with `prepare(ctx)` and pass it along.
 */
export function rankSizes(inputs: GarmentInput[], ctx: EngineContext, ready: Ready = prepare(ctx)): Ranking {
  const { settings } = ctx;
  const read = inputs.map((g) => {
    const parts = partsOfPiece(g, settings);
    return { g, parts, fields: parts.filter((p) => p.known).map((p) => p.field) };
  });
  const usable = read.filter((x) => x.fields.length > 0);
  const commonFields = (usable[0]?.fields ?? []).filter((f) => usable.every((x) => x.fields.includes(f)));
  const shared = new Set(commonFields);
  const candidates = usable.map(({ g, parts, fields }, index): Candidate => {
    const held = hold(g, parts, ctx, ready);
    let made: SizeEvaluation | undefined;
    return { g, parts, index, held, common: fields.length === commonFields.length ? held : hold(g, parts, ctx, ready, shared), evaluation: () => (made ??= explain(g, parts, held, ctx, ready)) };
  });

  const measured = SCORED_FIELDS.filter((f) => usable.length > 0 && usable.every((x) => scorable(x.g, settings).includes(f)));
  const byScore = candidates.length > 0 && candidates.every((c) => c.held.own && !isCutWide(c.g)) && FRAME.every((f) => measured.includes(f)) && coverageOf(measured, settings, usable[0]!.g) >= settings.minCoverage;
  const inOrder = (fabric?: FabricGroup) => (byScore ? orderByScore(candidates, measured, ctx, fabric) : orderByChance(candidates, fabric));
  const chest = ctx.body?.fullChestCm;
  const ranked = byScore ? inOrder() : ownLettersFirst(inOrder(), chest);

  const first = ranked[0];
  const canOrder = !!first && first.commonScore !== null && commonFields.length > 0;
  const between = canOrder ? nearlyEqual(ranked, byScore, chest) : null;
  // What someone always takes decides where nothing else does.
  const usual = between && ctx.usualSize && sameName(ctx.usualSize);
  const closest = canOrder ? ((usual && ranked.find((r) => between.sizes.includes(r.c.g.id) && sameName(r.c.g.label) === usual)) || first) : null;
  if (closest && closest !== first) ranked.unshift(...ranked.splice(ranked.indexOf(closest), 1));

  const closestByFabric: Ranking['closestByFabric'] = {};
  const fabrics = new Set(candidates.flatMap((c) => (c.held.own ? c.held.fabrics.map((f) => f.fabric!) : [])));
  for (const fabric of fabrics) closestByFabric[fabric] = fabrics.size > 1 ? inOrder(fabric)[0]?.c.g.id : ranked[0]?.c.g.id;

  const notes: string[] = [];
  const label = (id: string | undefined) => inputs.find((g) => g.id === id)?.label ?? '';
  if (byScore) for (const r of ranked) {
    if (closest && r !== closest && r.restricted !== 'none' && (r.commonScore ?? 0) > (closest.commonScore ?? 0)) {
      const where = r.c.evaluation().risks.some((x) => x.code === 'chest_tight') ? 'chest' : 'shoulder';
      notes.push(`${r.c.g.label} is trimmer through the body but restricts the ${where}, so it does not rank first.`);
    }
  }
  if (between) notes.push(between.text);
  if (closestByFabric.low && closestByFabric.medium && closestByFabric.low !== closestByFabric.medium) {
    notes.push(`The closest size depends on the fabric: ${label(closestByFabric.low)} if it barely stretches, ${label(closestByFabric.medium)} if it stretches moderately.`);
  }
  if (commonFields.length && usable.some((x) => x.fields.length > commonFields.length)) {
    notes.push(`Sizes are compared only on what is known of all of them: ${commonFields.map((f) => PART_LABELS[f].toLowerCase()).join(', ')}.`);
  }

  const bases = candidates.map((c) => basisOf(c.parts, c.held, settings));
  const verdict = closest?.c.evaluation().verdict;
  return {
    sizes: ranked.map(({ c, commonScore, restricted }) => ({ id: c.g.id, label: c.g.label, commonScore, restricted, get evaluation() { return c.evaluation(); } })),
    unranked: read.filter((x) => !x.fields.length).map((x) => x.g.id), commonFields,
    commonCoverage: bases.length ? Math.min(...bases.map((b) => b.coverage)) : 0,
    closest: closest?.c.g.id ?? null,
    closestByFabric, between,
    provisional: !byScore && !(bases.length && bases.every((b) => b.basis === 'measured')),
    goodBuy: verdict === 'strong' || verdict === 'try_first',
    notes,
  };
}
