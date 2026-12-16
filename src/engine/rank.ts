import { evaluateSize } from './evaluate';
import { comparableFields, coverageOf, orderingScore } from './score';
import { FIELD_LABELS } from './settings';
import { SCORED_FIELDS, type EngineContext, type FabricGroup, type GarmentInput, type ScenarioResult, type ScoredField, type SizeEvaluation } from './types';

export interface RankedSize {
  id: string;
  label: string;
  evaluation: SizeEvaluation;
  /** Ordering number on shared fields. The lower of the two when stretch is unknown. */
  commonScore: number | null;
  restricted: 'none' | 'caution' | 'serious';
}
export interface Ranking {
  sizes: RankedSize[];
  unranked: string[];
  commonFields: ScoredField[];
  commonCoverage: number;
  closest: string | null;
  closestByFabric: Partial<Record<FabricGroup, string>>;
  /** True when the order rests on too few shared numbers to back a verdict. */
  provisional: boolean;
  /** True when the closest size is also worth trying. */
  goodBuy: boolean;
  notes: string[];
}

const restriction = (s: ScenarioResult | undefined): RankedSize['restricted'] => {
  const frame = (s?.risks ?? []).filter((r) => r.code === 'chest_tight' || r.code === 'shoulder_narrow');
  return frame.some((r) => r.severity === 'serious') ? 'serious' : frame.length ? 'caution' : 'none';
};

const FRAME = ['shoulder', 'chest'] as const;
type Placed = RankedSize & { tier: number; index: number; frame: number | null };

/** Moves a size that restricts the chest or shoulders below every unrestricted size whose chest and shoulders fit at least as well. */
function placeRestricted(list: Placed[]): Placed[] {
  for (const r of list.filter((x) => x.tier === 1 && x.restricted === 'caution').reverse()) {
    const at = list.indexOf(r);
    const last = list.reduce((found, u, i) => (i > at && u.tier === 1 && u.restricted === 'none' && (r.frame === null || (u.frame ?? -1) >= r.frame) ? i : found), -1);
    if (last > at) list.splice(last, 0, ...list.splice(at, 1));
  }
  return list;
}

/**
 * Orders sizes on the fields they all publish.
 * 1. Sizes with no chest or shoulder restriction that are worth trying.
 * 2. Everything else that does not seriously restrict movement.
 * 3. Sizes that seriously restrict the chest or shoulders.
 * A restrictive size also stays below any unrestricted one whose chest and shoulders fit at least as well.
 * A trim waist or hem can therefore never carry it to the top.
 */
export function rankSizes(inputs: GarmentInput[], ctx: EngineContext): Ranking {
  const { settings } = ctx;
  const usable = inputs.filter((g) => comparableFields(g).length > 0);
  const unranked = inputs.filter((g) => !usable.includes(g)).map((g) => g.id);
  const commonFields = SCORED_FIELDS.filter((f) => usable.length > 0 && usable.every((g) => comparableFields(g).includes(f)));
  const commonCoverage = coverageOf(commonFields, settings);

  const order = (fabric?: FabricGroup): Placed[] =>
    placeRestricted(usable
      .map((g, index) => {
        const evaluation = evaluateSize(g, ctx);
        const scenarios = evaluation.scenarios.filter((s) => !fabric || s.fabric === fabric);
        const scores = scenarios.map((s) => orderingScore(g, s.fabric, settings, commonFields)).filter((s): s is number => s !== null);
        const commonScore = scores.length ? Math.min(...scores) : null;
        const levels = scenarios.map(restriction);
        const restricted = levels.includes('serious') ? 'serious' : levels.includes('caution') ? 'caution' : 'none';
        const tier = restricted === 'serious' ? 2 : restricted === 'none' && (commonScore ?? 0) >= settings.tryFirstScore ? 0 : 1;
        const frames = scenarios.map((s) => orderingScore(g, s.fabric, settings, FRAME.filter((f) => commonFields.includes(f)))).filter((s): s is number => s !== null);
        return { id: g.id, label: g.label, evaluation, commonScore, restricted, tier, index, frame: frames.length ? Math.min(...frames) : null } satisfies Placed;
      })
      .sort((a, b) => a.tier - b.tier || (b.commonScore ?? -1) - (a.commonScore ?? -1) || a.index - b.index));

  const ranked = order();
  const canOrder = commonFields.length > 0 && ranked.some((r) => r.commonScore !== null);
  const closest = canOrder ? ranked[0]! : null;

  const closestByFabric: Ranking['closestByFabric'] = {};
  for (const fabric of new Set(ranked.flatMap((r) => r.evaluation.scenarios.map((s) => s.fabric)))) closestByFabric[fabric] = order(fabric)[0]?.id;

  const notes: string[] = [];
  const label = (id: string | undefined) => inputs.find((g) => g.id === id)?.label ?? '';
  for (const r of ranked) {
    if (closest && r !== closest && r.restricted !== 'none' && (r.commonScore ?? 0) > (closest.commonScore ?? 0)) {
      const where = r.evaluation.risks.some((x) => x.code === 'chest_tight') ? 'chest' : 'shoulder';
      notes.push(`${r.label} is trimmer through the body but restricts the ${where}, so it does not rank first.`);
    }
  }
  if (closestByFabric.low && closestByFabric.medium && closestByFabric.low !== closestByFabric.medium) {
    notes.push(`The closest size depends on the fabric: ${label(closestByFabric.low)} if it barely stretches, ${label(closestByFabric.medium)} if it stretches moderately.`);
  }
  const uneven = usable.some((g) => comparableFields(g).length > commonFields.length);
  if (uneven && commonFields.length) notes.push(`Sizes are compared only on what they all publish: ${commonFields.map((f) => FIELD_LABELS[f].toLowerCase()).join(', ')}.`);

  const provisional = commonCoverage < settings.minCoverage || !commonFields.includes('chest') || !commonFields.includes('shoulder');
  const verdict = closest?.evaluation.verdict;
  return {
    sizes: ranked.map(({ tier: _tier, index: _index, frame: _frame, ...r }) => r),
    unranked, commonFields, commonCoverage,
    closest: closest?.id ?? null,
    closestByFabric, provisional,
    goodBuy: verdict === 'strong' || verdict === 'try_first',
    notes,
  };
}
