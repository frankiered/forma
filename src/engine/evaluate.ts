import { judge, partsOfPiece, type Judged, type Part } from './judge';
import { nearestReference } from './nearest';
import { guessedRisks, movementRisks } from './risks';
import { fabricGroup, isComparable, scoreGarment } from './score';
import { FIELD_LABELS, PART_LABELS, isOnLegs, vitalFields, weightsOf } from './settings';
import { nominalChestDifference, shapeFlags, shapeMetrics } from './shape';
import { partsOf } from './room';
import { deviation, manyOf, named, opening, outside, source, statement, wideOnPurpose } from './say';
import { hasDrawnWaist, isCutWide, ownRanges, targetsFor, type Targets } from './target';
import type {
  Basis, EngineContext, EngineSettings, FabricGroup, Flag, GarmentField, GarmentInput, GarmentScore, Graded, JudgedField, Level, Risk, ScenarioResult, SizeEvaluation, TargetFrom, Unit, Verdict,
} from './types';
import { formatLength, tidy } from './units';

const VERDICT_ORDER: Verdict[] = ['skip', 'insufficient', 'try_first', 'strong'];
const LEVELS: Level[] = ['low', 'medium', 'high'];
const lower = (level: Level): Level => LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)]!;
const weakest = (a: Level, b: Level): Level => LEVELS[Math.min(LEVELS.indexOf(a), LEVELS.indexOf(b))]!;

/** Below this a size is ruled out, where it is also clear that it is too small or too large and not only poorly known. */
const UNLIKELY = 0.3;
const CLEARLY = 0.7;
/** A strong match outside the trial ranges needs at least this. */
const STRONG_FROM = 0.8;
/** What a verdict from the score leaves room for, so that the chance beside it never says the opposite. */
const CHANCE: Partial<Record<Verdict, [number, number]>> = { strong: [0.75, 1], try_first: [UNLIKELY, 1], skip: [0, UNLIKELY] };

/** Said to someone who has told Forma nothing that clothes can be held against. */
export const NO_RANGES = 'Forma has no widths and lengths to hold this against yet. Add them under Profile, Trial ranges.';
const NO_NUMBERS = 'Nothing here says how big this is.';
const NO_PERSON = 'Forma knows nothing about you to hold this against yet. Add your measurements under Profile, or a piece that you like to your wardrobe.';

/** True where the person's own trial ranges were made for this kind of tee. They hold for a raglan as well, all but the shoulder. */
function hasOwnRanges(g: GarmentInput, { settings }: EngineContext): boolean {
  if (!settings.calibratedCategories.includes(g.category) || g.stretch === 'high') return false;
  const group = fabricGroup(g.stretch);
  return group ? !!settings.bands[group] : !!(settings.bands.low || settings.bands.medium);
}

// What is worked out once ---------------------------------------------------------------
/** Keeps what fits this person, because it is the same for every size and for every piece of one kind. It lasts as long as the one who asked for it holds on to it. */
export interface Ready { ranges(g: GarmentInput, group: FabricGroup | null, own: boolean): Targets }
export function prepare(ctx: EngineContext): Ready {
  const parts = partsOf(ctx.body, ctx.usualSize);
  const kept: { category: string; fit: GarmentInput['fit']; cut: string; high: boolean; drawn: boolean; group: FabricGroup | null; own: boolean; id: string | null; ranges: Targets }[] = [];
  return {
    ranges(g, group, own) {
      const high = g.stretch === 'high';
      const drawn = hasDrawnWaist(g);
      // A piece is never held against itself.
      const id = ctx.references.some((r) => r.id === g.id) ? g.id : null;
      const found = kept.find((k) => k.category === g.category && k.fit === g.fit && k.cut === g.cut && k.high === high && k.drawn === drawn && k.group === group && k.own === own && k.id === id);
      if (found) return found.ranges;
      const ranges = own ? { ...targetsFor(g, ctx, group, parts), ...ownRanges(ctx, group!, g.fit) } : targetsFor(g, ctx, group, parts);
      kept.push({ category: g.category, fit: g.fit, cut: g.cut, high, drawn, group, own, id, ranges });
      return ranges;
    },
  };
}
/** Of 991 tees whose store names the fabric, 973 have no elastane. So a fabric that nobody describes most likely barely stretches. */
const weightOfLow = (g: GarmentInput): number => (fabricGroup(g.likelyStretch ?? 'unknown') === 'medium' ? 0.2 : 0.8);

/** One size held against the person: once, or once for each fabric where the stretch is unknown and the trial ranges differ by fabric. */
export interface Held { own: boolean; fabrics: { fabric: FabricGroup | null; weight: number; judged: Judged }[]; likelihood: number | null }
export function hold(g: GarmentInput, parts: Part[], ctx: EngineContext, ready: Ready, only?: ReadonlySet<GarmentField>): Held {
  const own = hasOwnRanges(g, ctx);
  const group = fabricGroup(g.stretch);
  const groups: (FabricGroup | null)[] = !own || group ? [group] : (['low', 'medium'] as const).filter((f) => ctx.settings.bands[f]);
  const fabrics = groups.map((fabric) => ({ fabric, weight: groups.length < 2 ? 1 : fabric === 'low' ? weightOfLow(g) : 1 - weightOfLow(g), judged: judge(g, parts, ready.ranges(g, fabric, own), only) }));
  const known = fabrics.every((f) => f.judged.likelihood !== null);
  return { own, fabrics, likelihood: known ? fabrics.reduce((a, f) => a + f.weight * f.judged.likelihood!, 0) : null };
}

const isMeasured = (p: Part): boolean => p.known?.from === 'measured';
/** How much of what matters passes the test, from 0 to 100 in full percents. Rounded down, so that it never says more than is true. */
function shareOf(parts: Part[], test: (p: Part) => boolean): number {
  let [total, share] = [0, 0];
  for (const p of parts) {
    if (p.aside) continue;
    total += p.weight;
    if (test(p)) share += p.weight;
  }
  return total ? Math.floor(tidy((100 * share) / total)) : 0;
}
const heaviest = (held: Held) => held.fabrics.reduce((a, f) => (f.weight > a.weight ? f : a));
/** What the answer rests on, and how much of what matters was measured on the piece, from 0 to 100. */
export function basisOf(parts: Part[], held: Held, settings: EngineSettings): { basis: Basis | null; coverage: number } {
  const coverage = shareOf(parts, isMeasured);
  const { fields } = heaviest(held).judged;
  const from = (...kinds: JudgedField['from'][]) => fields.some((f) => kinds.includes(f.from));
  if (!fields.length) return { basis: null, coverage };
  if (coverage >= settings.minCoverage && parts.every((p) => !p.vital || isMeasured(p))) return { basis: 'measured', coverage };
  return { basis: from('measured', 'piece', 'derived') ? 'partly_measured' : from('garment_chart', 'body_chart') ? 'size_chart' : 'label', coverage };
}

// How good the numbers are ----------------------------------------------------------------
/** How trustworthy the numbers are. Says nothing about how many there are. */
function gradeEvidence(g: GarmentInput, parts: Part[], judged: JudgedField[], basis: Basis | null): Graded {
  const fields = parts.filter((p) => isComparable(g, p.field));
  const guesses = judged.filter((f) => f.from !== 'measured' && !isComparable(g, f.field));
  const reasons: string[] = [];
  let level: Level = 'high';
  const cap = (to: Level, reason: string) => {
    level = weakest(level, to);
    reasons.push(reason);
  };
  if (guesses.length) {
    const main = [...guesses].sort((a, b) => a.sd - b.sd)[0]!;
    const same = guesses.filter((f) => f.why === main.why).map((f) => f.field);
    cap(basis === 'size_chart' && main.sd > 1.5 ? 'low' : basis === 'label' ? 'low' : 'medium', `Worked out and not measured: ${named(same)}${source(main.why)}.`);
    const others = guesses.filter((f) => f.why !== main.why).map((f) => f.field);
    if (others.length) reasons.push(`Less sure still: ${named(others)}.`);
  }
  if (!fields.length) return guesses.length ? { level, reasons } : { level: 'low', reasons: ['No comparable garment measurements.'] };
  const of = (test: (m: NonNullable<GarmentInput['measurements'][GarmentField]>) => boolean) => fields.filter((p) => test(g.measurements[p.field]!));
  const weight = (fs: typeof fields) => fs.reduce((a, p) => a + p.weight, 0);
  const names = (fs: typeof fields) => named(fs.map((p) => p.field));

  const generic = of((m) => m.reliability === 'retailer_generic');
  const typed = of((m) => m.reliability === 'manual');
  const unstated = of((m) => m.method === 'unstated');
  const landmark = of((m) => m.landmark === 'unknown');
  if (generic.length) cap('low', `Brand-wide chart used for ${names(generic)}.`);
  if (unstated.length) cap(weight(unstated) > weight(fields) / 2 ? 'low' : 'medium', `Measuring method not stated for ${names(unstated)}.`);
  if (typed.length) cap('medium', `Entered by hand, not read from the product page: ${names(typed)}.`);
  if (landmark.length) cap('medium', `Measuring points not confirmed for ${names(landmark)}.`);
  if (g.conflicts.length) cap('medium', `Sources disagree on ${named(g.conflicts)}.`);
  if (g.stretch === 'unknown') cap('medium', 'Fabric stretch is not confirmed.');
  if (!reasons.length) reasons.push('Product-specific numbers, comparable method, known stretch.');
  return { level, reasons };
}

// The verdict -----------------------------------------------------------------------------
/** The answer where the score cannot give one. An estimate can rule a size out, but it never makes a strong match. */
function fromChance(likelihood: number, fields: JudgedField[]): Extract<Verdict, 'skip' | 'try_first'> {
  return likelihood < UNLIKELY && fields.some((f) => Math.max(f.tooSmall, f.tooLarge) >= CLEARLY) ? 'skip' : 'try_first';
}
/**
 * The answer from the score, for a tee that was measured well enough to have one. Null leaves it to the chance.
 * The score does not know that a piece is cut wide on purpose, so it cannot turn one down for that. `sleeve` is what is wrong with a long sleeve, which has no part in the score.
 */
function fromScore(s: GarmentScore, risks: Risk[], flags: Flag[], evidence: Graded, silhouette: SizeEvaluation['silhouette'], wide: boolean, sleeve: string[], ctx: EngineContext): { verdict: Verdict; reasons: string[] } | null {
  const { settings } = ctx;
  const dealbreaker = risks.find((r) => r.severity === 'serious' && r.verified);
  if (dealbreaker) return { verdict: 'skip', reasons: [dealbreaker.text] };
  if (s.score === null) return null;
  if (s.score < settings.tryFirstScore) return !wide && s.coverage >= settings.goodCoverage ? { verdict: 'skip', reasons: [`Too far outside your trial ranges.`] } : null;
  const concerns = [
    ...risks.filter((r) => r.severity !== 'note').map((r) => r.text),
    ...flags.filter((f) => f.severity === 'warning').map((f) => f.text),
    ...(silhouette === 'unresolved' ? ['Midsection or hem width is unknown, so the silhouette is unresolved.'] : []),
    ...sleeve,
    ...(evidence.level === 'low' ? ['The evidence behind these numbers is weak.'] : []),
  ];
  if (s.score >= settings.strongScore && !concerns.length) return { verdict: 'strong', reasons: ['Inside or close to your trial ranges with no open concern.'] };
  return { verdict: 'try_first', reasons: concerns.length ? concerns : ['Close to your trial ranges, with a compromise worth checking in person.'] };
}

/** The one reason that matters most comes first, and the answer stands in front of it. Then where the number is from, and the next thing that is off. */
function reasonsFor(g: GarmentInput, fields: JudgedField[], likelihood: number, verdict: Verdict, weights: Partial<Record<GarmentField, number>>, unit: Unit): string[] {
  const off = outside(fields, weights);
  const vital = vitalFields(g.category);
  // The chest before the shoulder, and then whatever counts most.
  const main = (['chest', ...vital] as GarmentField[]).map((v) => fields.find((f) => f.field === v)).find((f) => f) ?? [...fields].sort((a, b) => (weights[b.field] ?? 10) - (weights[a.field] ?? 10))[0]!;
  const worst = off[0];
  const speaks = worst && (verdict === 'skip' || worst.distanceCm >= 1 || likelihood < 0.6) ? worst : null;
  const answer = verdict === 'skip' ? '' : opening(likelihood) || (speaks ? '' : 'Hard to say.');
  const say = (text: string) => `${answer ? `${answer} ` : ''}${text}`;
  const onPurpose = speaks ? null : wideOnPurpose(fields, weights, unit);
  if (onPurpose) return [say(onPurpose), statement(main, unit)];
  if (!speaks) return [say(statement(main, unit)), ...off.slice(0, 1).map((f) => deviation(f, g.label, unit))];
  return [say(deviation(speaks, g.label, unit)), ...(speaks.from === 'measured' ? [] : [statement(speaks, unit)]), ...off.slice(1, 2).map((f) => deviation(f, g.label, unit))];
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
  insufficient: 'Not enough is known to call it.',
};
const HELD_AGAINST: Partial<Record<TargetFrom, (category: string) => string>> = {
  tees: (c) => (c === 'tshirt' ? 'Held against the tees you like in another fabric or cut.' : `Held against your taste in tees, because no ${manyOf(c)} in your wardrobe say more.`),
  body: (c) => `Held against your body and the usual room in ${manyOf(c)}. A rated piece in your wardrobe would make it surer.`,
  usual_size: () => 'Held against the size you usually take. Your measurements would make it much surer.',
};

// One size --------------------------------------------------------------------------------
export const evaluateSize = (g: GarmentInput, ctx: EngineContext, ready: Ready = prepare(ctx)): SizeEvaluation => {
  const parts = partsOfPiece(g, ctx.settings);
  return explain(g, parts, hold(g, parts, ctx, ready), ctx, ready);
};
/** Everything there is to say about one size that was held against the person. */
export function explain(g: GarmentInput, parts: Part[], held: Held, ctx: EngineContext, ready: Ready): SizeEvaluation {
  const { settings } = ctx;
  const unit = ctx.unit ?? 'cm';
  const onLegs = isOnLegs(g.category);
  const weights = weightsOf(g.category, settings);
  const { own } = held;
  const main = heaviest(held);
  const judged = main.judged.fields;
  const { basis, coverage } = basisOf(parts, held, settings);
  const measured = basis === 'measured';
  const silhouette = (onLegs ? (['hip', 'thigh'] as const) : (['waist', 'hem'] as const)).every((f) => isComparable(g, f)) ? 'resolved' : 'unresolved';
  const evidence = gradeEvidence(g, parts, judged, basis);
  const flags = own ? shapeFlags(g, settings, ctx.preferredHem) : [];
  const wide = isCutWide(g);

  // Once for each fabric, as long as the trial ranges apply.
  const answered = held.fabrics.flatMap(({ fabric, judged: j }) => {
    if (!own || !fabric) return [];
    const scored = scoreGarment(g, fabric, settings);
    const risks = movementRisks(g, settings.bands[fabric]!, ctx);
    const sleeve = j.fields.filter((f) => parts.some((p) => p.aside && p.field === f.field) && Math.max(f.tooSmall, f.tooLarge) > 0.5).map((f) => deviation(f, g.label, unit));
    const answer = fromScore(scored, risks, flags, evidence, silhouette, wide, sleeve, ctx);
    const verdict: Verdict = answer?.verdict ?? (j.likelihood === null ? 'insufficient' : fromChance(j.likelihood, j.fields));
    return [{ scenario: { ...scored, risks, verdict, verdictReasons: answer?.reasons ?? (scored.withheldBecause.length ? scored.withheldBecause : [wide ? 'It is cut wide on purpose, which the score does not know.' : 'Outside your trial ranges, but too little is known to rule it out.']) } satisfies ScenarioResult, byScore: !!answer }];
  });
  const scenarios: ScenarioResult[] = answered.map((x) => x.scenario);
  const scenariosDisagree = new Set(scenarios.map((s) => s.verdict)).size > 1;
  const cautious = [...scenarios].sort((a, b) => VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict) || (a.score ?? 0) - (b.score ?? 0))[0];
  const byScore = answered.length > 0 && answered.every((x) => x.byScore);
  const risks = [...(own ? (cautious?.risks ?? []) : movementRisks(g, null, ctx)), ...guessedRisks(judged, unit)];

  let verdict: Verdict;
  let verdictReasons: string[];
  let likelihood = held.likelihood;
  if (likelihood === null) {
    verdict = 'insufficient';
    const known = parts.some((p) => p.known);
    const nobody = !Object.keys(ready.ranges(g, main.fabric, own)).length;
    verdictReasons = [nobody ? (g.category === 'tshirt' ? NO_RANGES : NO_PERSON) : known ? NO_PERSON : NO_NUMBERS];
  } else if (byScore) {
    // A strong match needs a known fabric, even when both scenarios happen to agree.
    verdict = g.stretch === 'unknown' && cautious!.verdict === 'strong' ? 'try_first' : cautious!.verdict;
    verdictReasons = [...cautious!.verdictReasons];
    const [least, most] = CHANCE[verdict] ?? [0, 1];
    likelihood = Math.min(most, Math.max(least, likelihood));
  } else {
    verdict = fromChance(likelihood, judged);
    const concerned = risks.some((r) => r.severity !== 'note') || evidence.level === 'low' || wide || g.cut === 'unusual' || g.stretch === 'unknown' || g.stretch === 'high';
    const likesThese = parts.every((p) => !p.vital || judged.find((f) => f.field === p.field)?.target.from === 'wardrobe');
    if (!own && measured && likesThese && !concerned && likelihood >= STRONG_FROM) verdict = 'strong';
    verdictReasons = verdict === 'strong' ? [`Close to the ${manyOf(g.category)} you like, with no open concern.`] : reasonsFor(g, judged, likelihood, verdict, weights, unit);
  }
  // The garment model has moved its numbers for this already. Moving the choice as well would count it twice.
  if (likelihood !== null && g.advice) verdictReasons.push(`The store says to take a size ${g.advice > 0 ? 'up' : 'down'}, which is already counted here.`);
  if (likelihood !== null && g.stretch === 'unknown' && own && (byScore || scenariosDisagree)) verdictReasons.push(scenariosDisagree ? 'The answer changes with the fabric, and its stretch is not confirmed.' : 'Fabric stretch is not confirmed.');

  const scores = scenarios.map((s) => s.score);
  const allScored = scores.length > 0 && scores.every((s): s is number => s !== null);

  // Confidence in the prediction, which also depends on how much you have worn that is comparable.
  const group = fabricGroup(g.stretch);
  const targetFrom = judged.length ? judged.reduce((a, f) => ((weights[f.field] ?? 0) > (weights[a.field] ?? 0) ? f : a)).target.from : null;
  let level: Level = evidence.level;
  const confidenceReasons: string[] = [];
  const weaken = (to: Level, reason: string) => {
    level = weakest(level, to);
    confidenceReasons.push(reason);
  };
  if (evidence.level !== 'high') confidenceReasons.push(`Evidence quality is ${evidence.level}.`);
  if (likelihood === null) weaken('low', 'There is nothing to compare.');
  else if (coverage < settings.minCoverage) weaken(coverage < settings.minCoverage / 2 && basis !== 'size_chart' ? 'low' : 'medium', coverage ? `Only ${Math.round(coverage)}% of what matters was measured on this piece.` : 'Nothing was measured on this piece.');
  const against = targetFrom && HELD_AGAINST[targetFrom];
  if (against) weaken(targetFrom === 'usual_size' ? 'low' : 'medium', against(g.category));
  const rated = ctx.references.filter((r) => r.id !== g.id && r.category === g.category && group !== null && fabricGroup(r.stretch) === group).length;
  if (own && group !== null && rated < 3) weaken('medium', `You have rated ${rated === 1 ? 'only one tee' : `${rated || 'no'} tees`} in a comparable fabric.`);
  if (risks.some((r) => r.code === 'ride_up' || r.code === 'waist_untested')) weaken('low', 'Narrower than anything you have tested.');
  if (scenariosDisagree) weaken('low', 'The two fabric scenarios disagree.');
  else if (own && g.stretch === 'unknown') level = lower(level);

  const missingEvidence = parts.filter((p) => !p.aside && !isMeasured(p)).map(({ field: f }) => {
    const why = g.conflicts.includes(f) ? 'sources disagree' : g.measurements[f] ? (isComparable(g, f) ? 'from a brand-wide chart' : 'measured at a different point') : g.expected?.[f] ? 'worked out, not measured' : 'not published';
    return `${PART_LABELS[f]}: ${why}.`;
  });
  if (g.cut === 'unusual' && !onLegs) missingEvidence.push('Shoulder: cut in another way, so its width cannot be compared.');
  if (!onLegs && own && !isComparable(g, 'acrossBack')) missingEvidence.push('Upper back: no measurement, so reach across the back is untested. Shoulder width does not answer it.');
  if (g.stretch === 'unknown') missingEvidence.push('Stretch: not confirmed. Composition alone does not settle it.');
  if (own && g.hemType === 'unknown') missingEvidence.push('Hem shape: not stated.');

  const worst = outside(judged, weights)[0];
  return {
    id: g.id,
    label: g.label,
    calibrated: own,
    basis,
    likelihood: likelihood === null ? null : Math.round(likelihood * 1000) / 1000,
    judged,
    targetFrom,
    scenarios,
    scenariosDisagree,
    score: allScored && scores.length === 1 ? scores[0]! : null,
    scoreRange: allScored && scores.length === 2 ? [Math.min(...scores), Math.max(...scores)] : null,
    coverage,
    known: shareOf(parts, (p) => !!p.known),
    verdict,
    verdictReasons,
    silhouette,
    evidence,
    confidence: { level, reasons: confidenceReasons.length ? confidenceReasons : [`Good evidence and several comparable ${manyOf(g.category)}.`] },
    nominalChestCm: nominalChestDifference(g, ctx.body),
    shape: shapeMetrics(g),
    flags,
    risks,
    positives: own && cautious
      ? cautious.fields.filter((f) => f.direction === 'within').map((f) => `${FIELD_LABELS[f.field]} is inside your trial range.`)
      : judged.filter((f) => f.direction === 'within' && f.from === 'measured').map((f) => `${PART_LABELS[f.field]} is inside the range that should fit you.`),
    nearest: nearestReference(g, ctx.references, settings),
    missingEvidence,
    compromise: byScore ? describeCompromise(cautious, unit) : worst ? deviation(worst, g.label, unit) : judged.length ? 'Nothing that is known falls outside what should fit you.' : 'Not enough is known to name one.',
    summary: SUMMARY[verdict],
  };
}

