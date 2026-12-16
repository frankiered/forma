import { nearestReference } from './nearest';
import { movementRisks } from './risks';
import { comparableFields, coverageOf, fabricGroup, isComparable, scoreGarment } from './score';
import { FIELD_LABELS } from './settings';
import { nominalChestDifference, shapeFlags, shapeMetrics } from './shape';
import {
  SCORED_FIELDS,
  type EngineContext, type FabricGroup, type Flag, type GarmentInput, type GarmentScore, type Graded, type Level,
  type Risk, type ScenarioResult, type SizeEvaluation, type Unit, type Verdict,
} from './types';
import { formatLength } from './units';

const VERDICT_ORDER: Verdict[] = ['skip', 'insufficient', 'try_first', 'strong'];
const LEVELS: Level[] = ['low', 'medium', 'high'];
const lower = (level: Level): Level => LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)]!;
const weakest = (a: Level, b: Level): Level => LEVELS[Math.min(LEVELS.indexOf(a), LEVELS.indexOf(b))]!;
const list = (items: string[]): string => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const named = (fields: readonly (typeof SCORED_FIELDS)[number][]) => list(fields.map((f) => FIELD_LABELS[f].toLowerCase()));

/** Said to someone new. Anything else that stops a score is about the piece, and this one is about the account. */
export const NO_RANGES = 'Forma has no widths and lengths to hold this against yet. Add them under Profile, Trial ranges.';
function uncalibratedReason(g: GarmentInput, ctx: EngineContext): string | null {
  const { settings } = ctx;
  if (!settings.calibratedCategories.includes(g.category)) return 'This category is stored for reference. The scoring has only been set up for tees.';
  if (g.cut === 'unusual') return 'This cut, such as raglan, drop shoulder or oversized, needs its own calibration.';
  if (g.stretch === 'high') return 'High stretch fabric needs its own calibration.';
  if (!settings.bands.low && !settings.bands.medium) return NO_RANGES;
  const group = fabricGroup(g.stretch);
  if (group && !settings.bands[group]) return 'You have no trial ranges for this kind of fabric yet.';
  return null;
}

/** How trustworthy the published numbers are. Says nothing about how many there are. */
function gradeEvidence(g: GarmentInput, ctx: EngineContext): Graded {
  const fields = comparableFields(g);
  const reasons: string[] = [];
  if (!fields.length) return { level: 'low', reasons: ['No comparable garment measurements.'] };
  const of = (test: (f: (typeof fields)[number]) => boolean) => fields.filter(test);
  const weight = (fs: typeof fields) => fs.reduce((a, f) => a + ctx.settings.weights[f], 0);
  let level: Level = 'high';
  const cap = (to: Level, reason: string) => {
    level = weakest(level, to);
    reasons.push(reason);
  };

  const generic = of((f) => g.measurements[f]!.reliability === 'retailer_generic');
  const typed = of((f) => g.measurements[f]!.reliability === 'manual');
  const unstated = of((f) => g.measurements[f]!.method === 'unstated');
  const landmark = of((f) => g.measurements[f]!.landmark === 'unknown');
  if (generic.length) cap('low', `Brand-wide chart used for ${named(generic)}.`);
  if (unstated.length) cap(weight(unstated) > weight(fields) / 2 ? 'low' : 'medium', `Measuring method not stated for ${named(unstated)}.`);
  if (typed.length) cap('medium', `Entered by hand, not read from the product page: ${named(typed)}.`);
  if (landmark.length) cap('medium', `Measuring points not confirmed for ${named(landmark)}.`);
  if (g.conflicts.length) cap('medium', `Sources disagree on ${list(g.conflicts.map((f) => FIELD_LABELS[f].toLowerCase()))}.`);
  if (g.stretch === 'unknown') cap('medium', 'Fabric stretch is not confirmed.');
  if (!reasons.length) reasons.push('Product-specific numbers, comparable method, known stretch.');
  return { level, reasons };
}

function decide(s: GarmentScore, risks: Risk[], flags: Flag[], evidence: Graded, silhouette: SizeEvaluation['silhouette'], ctx: EngineContext): { verdict: Verdict; reasons: string[] } {
  const { settings } = ctx;
  const dealbreaker = risks.find((r) => r.severity === 'serious' && r.verified);
  if (dealbreaker) return { verdict: 'skip', reasons: [dealbreaker.text] };
  if (s.score === null) return { verdict: 'insufficient', reasons: s.withheldBecause };
  if (s.score < settings.tryFirstScore) {
    return s.coverage >= settings.goodCoverage
      ? { verdict: 'skip', reasons: [`Too far outside your trial ranges.`] }
      : { verdict: 'insufficient', reasons: ['The published numbers look poor, but too few are known to rule it out.'] };
  }
  const concerns = [
    ...risks.filter((r) => r.severity !== 'note').map((r) => r.text),
    ...flags.filter((f) => f.severity === 'warning').map((f) => f.text),
    ...(silhouette === 'unresolved' ? ['Midsection or hem width is unknown, so the silhouette is unresolved.'] : []),
    ...(evidence.level === 'low' ? ['The evidence behind these numbers is weak.'] : []),
  ];
  if (s.score >= settings.strongScore && !concerns.length) return { verdict: 'strong', reasons: ['Inside or close to your trial ranges with no open concern.'] };
  return { verdict: 'try_first', reasons: concerns.length ? concerns : ['Close to your trial ranges, with a compromise worth checking in person.'] };
}

function describeCompromise(scenario: ScenarioResult | undefined, unit: Unit): string {
  const worst = scenario?.fields.filter((f) => f.direction !== 'within').sort((a, b) => (b.maxContribution - b.contribution) - (a.maxContribution - a.contribution))[0];
  if (!worst) return scenario?.fields.length ? 'Nothing measured falls outside your trial ranges.' : 'Not enough is published to name one.';
  const lengthwise = worst.field === 'frontLength' || worst.field === 'sleeveLength';
  const word = worst.direction === 'above' ? (lengthwise ? 'longer' : 'wider') : lengthwise ? 'shorter' : 'narrower';
  return `${FIELD_LABELS[worst.field]} is ${formatLength(worst.distanceCm, unit)} ${word} than your trial range.`;
}

const SUMMARY: Record<Verdict, string> = {
  strong: 'Strong match on paper. Buy it if you like it, and keep the tags on until you have moved in it.',
  try_first: 'Worth trying, not worth assuming.',
  skip: 'Leave it.',
  insufficient: 'Not enough is published to call it.',
};

export function evaluateSize(g: GarmentInput, ctx: EngineContext): SizeEvaluation {
  const { settings } = ctx;
  const unit = ctx.unit ?? 'cm';
  const blocked = uncalibratedReason(g, ctx);
  const silhouette = isComparable(g, 'waist') && isComparable(g, 'hem') ? 'resolved' : 'unresolved';
  const evidence = gradeEvidence(g, ctx);
  const flags = blocked ? [] : shapeFlags(g, settings, ctx.preferredHem);
  const present = comparableFields(g);
  const coverage = coverageOf(present, settings);

  const group = fabricGroup(g.stretch);
  const fabrics: FabricGroup[] = blocked ? [] : group ? [group] : (['low', 'medium'] as const).filter((f) => settings.bands[f]);
  const scenarios: ScenarioResult[] = fabrics.map((fabric) => {
    const scored = scoreGarment(g, fabric, settings);
    const risks = movementRisks(g, settings.bands[fabric]!, ctx);
    const { verdict, reasons } = decide(scored, risks, flags, evidence, silhouette, ctx);
    return { ...scored, risks, verdict, verdictReasons: reasons };
  });

  const scenariosDisagree = new Set(scenarios.map((s) => s.verdict)).size > 1;
  const cautious = [...scenarios].sort((a, b) => VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict) || (a.score ?? 0) - (b.score ?? 0))[0];
  // A strong match needs a known fabric, even when both scenarios happen to agree.
  const verdict: Verdict = !cautious ? 'insufficient' : g.stretch === 'unknown' && cautious.verdict === 'strong' ? 'try_first' : cautious.verdict;
  const verdictReasons = [...(blocked ? [blocked] : (cautious?.verdictReasons ?? []))];
  if (g.stretch === 'unknown' && !blocked) verdictReasons.push(scenariosDisagree ? 'The answer changes with the fabric, and its stretch is not confirmed.' : 'Fabric stretch is not confirmed.');

  const scores = scenarios.map((s) => s.score);
  const allScored = scores.length > 0 && scores.every((s): s is number => s !== null);
  const risks = cautious?.risks ?? [];

  // Confidence in the prediction, which also depends on how much you have worn that is comparable.
  const rated = ctx.references.filter((r) => r.id !== g.id && r.category === g.category && group !== null && fabricGroup(r.stretch) === group).length;
  let level: Level = evidence.level;
  const confidenceReasons: string[] = [];
  const weaken = (to: Level, reason: string) => {
    level = weakest(level, to);
    confidenceReasons.push(reason);
  };
  if (evidence.level !== 'high') confidenceReasons.push(`Evidence quality is ${evidence.level}.`);
  if (blocked || !allScored) weaken('low', 'No overall score could be given.');
  if (group !== null && rated < 3) weaken('medium', `You have rated ${rated === 1 ? 'only one tee' : `${rated || 'no'} tees`} in a comparable fabric.`);
  if (risks.some((r) => r.code === 'ride_up' || r.code === 'waist_untested')) weaken('low', 'Narrower than anything you have tested.');
  if (scenariosDisagree) weaken('low', 'The two fabric scenarios disagree.');
  else if (g.stretch === 'unknown') level = lower(level);

  const missingEvidence = SCORED_FIELDS.filter((f) => !isComparable(g, f)).map((f) => {
    const why = g.conflicts.includes(f) ? 'sources disagree' : g.measurements[f] ? 'measured at a different point' : 'not published';
    return `${FIELD_LABELS[f]}: ${why}.`;
  });
  if (!isComparable(g, 'acrossBack')) missingEvidence.push('Upper back: no measurement, so reach across the back is untested. Shoulder width does not answer it.');
  if (g.stretch === 'unknown') missingEvidence.push('Stretch: not confirmed. Composition alone does not settle it.');
  if (g.hemType === 'unknown') missingEvidence.push('Hem shape: not stated.');

  const positives = (cautious?.fields ?? []).filter((f) => f.direction === 'within').map((f) => `${FIELD_LABELS[f.field]} is inside your trial range.`);
  return {
    id: g.id,
    label: g.label,
    calibrated: !blocked,
    scenarios,
    scenariosDisagree,
    score: allScored && scores.length === 1 ? scores[0]! : null,
    scoreRange: allScored && scores.length === 2 ? [Math.min(...scores), Math.max(...scores)] : null,
    coverage,
    verdict,
    verdictReasons,
    silhouette,
    evidence,
    confidence: { level, reasons: confidenceReasons.length ? confidenceReasons : ['Good evidence and several comparable tees.'] },
    nominalChestCm: nominalChestDifference(g, ctx.body),
    shape: shapeMetrics(g),
    flags,
    risks,
    positives,
    nearest: nearestReference(g, ctx.references, settings),
    missingEvidence,
    compromise: describeCompromise(cautious, unit),
    summary: SUMMARY[verdict],
  };
}
