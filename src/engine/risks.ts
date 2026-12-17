import { FIELD_REGION } from './settings';
import { isComparable, isLongSleeved } from './score';
import { oneOf } from './say';
import type { BandSet, EngineContext, Field, GarmentField, GarmentInput, JudgedField, ReferenceGarment, Region, Risk, ScoredField, Unit } from './types';
import { formatLength, formatNumber, tidy } from './units';

/** Verified means tied to this product or to the owner's own tape, at a known point on the garment. */
function isVerified(g: GarmentInput, field: Field): boolean {
  const m = g.measurements[field];
  return !!m && (m.reliability === 'owner_measured' || m.reliability === 'retailer_product') && (m.landmark === 'same' || m.landmark === 'similar') && m.method !== 'unstated';
}

/** Smallest value among garments of its kind that did not feel tight there. Null when nothing is known. */
export function comfortableMinimum(references: ReferenceGarment[], field: Field, region: Region): number | null {
  const worn = references.filter((r) => isComparable(r, field) && (r.feedback[region] ?? -1) >= 0).map((r) => r.measurements[field]!.cm);
  return worn.length ? Math.min(...worn) : null;
}

const PULL = { chest: 'Expect pull across the chest when you reach.', shoulder: 'Raising your arms may pull the seams.' };

/** What the numbers of the piece itself say about moving in it. Without trial ranges (`bands`), they are only held against what was worn before. */
export function movementRisks(g: GarmentInput, bands: BandSet | null, ctx: EngineContext): Risk[] {
  const { settings } = ctx;
  const unit = ctx.unit ?? 'cm';
  const references = ctx.references.filter((r) => r.id !== g.id && r.category === g.category);
  const risks: Risk[] = [];
  const value = (f: Field) => (isComparable(g, f) ? g.measurements[f]!.cm : null);

  const narrow = (field: ScoredField, code: string, seriousBelow: number, consequence: string) => {
    const v = value(field);
    if (v === null || !bands) return;
    const short = tidy(bands[field].min - v);
    if (short <= 0) return;
    const verified = isVerified(g, field);
    const serious = short >= seriousBelow;
    risks.push({
      code, region: FIELD_REGION[field], severity: serious ? 'serious' : 'caution', verified,
      text: `${field === 'chest' ? 'Chest' : 'Shoulder'} is ${formatLength(short, unit)} under your trial range. ${consequence}${serious && !verified ? ' The number is not verified, so check it before ruling the size out.' : ''}`,
    });
  };
  narrow('chest', 'chest_tight', settings.chestSeriousBelowCm, PULL.chest);
  narrow('shoulder', 'shoulder_narrow', settings.shoulderSeriousBelowCm, PULL.shoulder);
  if (!references.length) return risks;

  const any = `any ${oneOf(g.category)} you have worn comfortably`;
  const untested = (field: Field, region: Region, code: string, severity: Risk['severity'], text: (gap: string) => string, among = references) => {
    const v = value(field);
    const floor = v === null ? null : comfortableMinimum(among, field, region);
    if (v === null || floor === null || v >= floor) return;
    risks.push({ code, region, severity, verified: isVerified(g, field), text: text(formatLength(tidy(floor - v), unit)) });
  };
  untested('waist', 'waist', 'waist_untested', 'caution', (gap) => `Midsection is ${gap} narrower than ${any}. Low confidence until you sit and reach in it.`);
  untested('hem', 'hemWidth', 'ride_up', 'caution', (gap) => `Hem is ${gap} narrower than ${any}, so it may catch on the hips and ride up. Low confidence.`);
  untested('sleeveOpening', 'opening', 'opening_untested', 'caution', (gap) => `Sleeve opening is ${gap} narrower than any you have worn comfortably.`, references.filter((r) => isLongSleeved(r) === isLongSleeved(g)));
  untested('upperSleeve', 'biceps', 'upper_sleeve_untested', 'note', (gap) => `Upper sleeve is ${gap} narrower than any you have worn comfortably. That is a comparison with your ${g.category === 'tshirt' ? 'tees' : 'own pieces'}, not a limit.`);

  const armhole = value('armhole');
  const armholes = armhole === null ? [] : references.filter((r) => isComparable(r, 'armhole')).map((r) => r.measurements.armhole!.cm);
  if (armhole !== null && armholes.length) {
    const [low, high] = [Math.min(...armholes), Math.max(...armholes)];
    if (armhole < low) risks.push({ code: 'armhole_shallow', region: 'upperBack', severity: 'note', verified: false, text: `Armhole is ${formatLength(tidy(low - armhole), unit)} shallower than any you have worn.` });
    if (armhole > high) risks.push({ code: 'armhole_deep', region: 'upperBack', severity: 'note', verified: false, text: `Armhole is ${formatLength(tidy(armhole - high), unit)} deeper than any you have worn, so raising your arms may lift the hem.` });
  }
  return risks;
}

const TIGHT: Partial<Record<GarmentField, { code: string; region: Region; its: string; means: string }>> = {
  chest: { code: 'chest_tight', region: 'chest', its: 'Chest', means: PULL.chest }, shoulder: { code: 'shoulder_narrow', region: 'shoulders', its: 'Shoulder', means: PULL.shoulder },
  trouserWaistband: { code: 'waistband_tight', region: 'waist', its: 'Waistband', means: 'It may not close, or pinch when you sit.' }, hip: { code: 'hip_tight', region: 'waist', its: 'Hip', means: 'Expect pull across the seat when you sit.' },
  thigh: { code: 'thigh_tight', region: 'waist', its: 'Thigh', means: 'Expect pull when you climb stairs.' }, neck: { code: 'neck_tight', region: 'collar', its: 'Collar', means: 'It may not button comfortably.' },
};
/**
 * The same where the number or the range was worked out. These are warnings to look at, never verified, and the verdict does not read them.
 * What the trial ranges say about a measured part was said above already.
 */
export function guessedRisks(judged: JudgedField[], unit: Unit): Risk[] {
  return judged.flatMap((f): Risk[] => {
    const tight = TIGHT[f.field];
    if (!tight || (f.from === 'measured' && f.target.from === 'trial_ranges') || f.direction !== 'below' || f.tooSmall < 0.5) return [];
    const short = unit === 'in' ? `${formatNumber(Math.max(0.25, Math.round(f.distanceCm / 2.54 / 0.25) * 0.25) * 2.54, 'in')} in` : `${Math.max(0.5, Math.round(f.distanceCm * 2) / 2)} cm`;
    return [{ code: tight.code, region: tight.region, severity: f.tooSmall >= 0.8 ? 'serious' : 'caution', verified: false, text: `${tight.its} ${f.from === 'measured' ? 'is' : 'should be'} about ${short} too narrow. ${tight.means}` }];
  });
}
