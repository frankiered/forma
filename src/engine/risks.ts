import { FIELD_REGION } from './settings';
import { isComparable } from './score';
import type { BandSet, EngineContext, Field, GarmentInput, ReferenceGarment, Region, Risk, ScoredField } from './types';
import { formatLength, tidy } from './units';

/** Verified means tied to this product or to the owner's own tape, at a known point on the garment. */
function isVerified(g: GarmentInput, field: Field): boolean {
  const m = g.measurements[field];
  return !!m && (m.reliability === 'owner_measured' || m.reliability === 'retailer_product') && (m.landmark === 'same' || m.landmark === 'similar') && m.method !== 'unstated';
}

/** Smallest value among tees that did not feel tight there. Null when nothing is known. */
export function comfortableMinimum(references: ReferenceGarment[], field: Field, region: Region): number | null {
  const worn = references.filter((r) => isComparable(r, field) && (r.feedback[region] ?? -1) >= 0).map((r) => r.measurements[field]!.cm);
  return worn.length ? Math.min(...worn) : null;
}

export function movementRisks(g: GarmentInput, bands: BandSet, ctx: EngineContext): Risk[] {
  const { settings } = ctx;
  const unit = ctx.unit ?? 'cm';
  const references = ctx.references.filter((r) => r.id !== g.id && r.category === g.category);
  const risks: Risk[] = [];
  const value = (f: Field) => (isComparable(g, f) ? g.measurements[f]!.cm : null);

  const narrow = (field: ScoredField, code: string, seriousBelow: number, consequence: string) => {
    const v = value(field);
    if (v === null) return;
    const short = tidy(bands[field].min - v);
    if (short <= 0) return;
    const verified = isVerified(g, field);
    const serious = short >= seriousBelow;
    risks.push({
      code, region: FIELD_REGION[field], severity: serious ? 'serious' : 'caution', verified,
      text: `${field === 'chest' ? 'Chest' : 'Shoulder'} is ${formatLength(short, unit)} under your trial range. ${consequence}${serious && !verified ? ' The number is not verified, so check it before ruling the size out.' : ''}`,
    });
  };
  narrow('chest', 'chest_tight', settings.chestSeriousBelowCm, 'Expect pull across the chest when you reach.');
  narrow('shoulder', 'shoulder_narrow', settings.shoulderSeriousBelowCm, 'Raising your arms may pull the seams.');

  const untested = (field: Field, region: Region, code: string, severity: Risk['severity'], text: (gap: string) => string) => {
    const v = value(field);
    const floor = comfortableMinimum(references, field, region);
    if (v === null || floor === null || v >= floor) return;
    risks.push({ code, region, severity, verified: isVerified(g, field), text: text(formatLength(tidy(floor - v), unit)) });
  };
  untested('waist', 'waist', 'waist_untested', 'caution', (gap) => `Midsection is ${gap} narrower than any tee you have worn comfortably. Low confidence until you sit and reach in it.`);
  untested('hem', 'hemWidth', 'ride_up', 'caution', (gap) => `Hem is ${gap} narrower than any tee you have worn comfortably, so it may catch on the hips and ride up. Low confidence.`);
  untested('sleeveOpening', 'opening', 'opening_untested', 'caution', (gap) => `Sleeve opening is ${gap} narrower than any you have worn comfortably.`);
  untested('upperSleeve', 'biceps', 'upper_sleeve_untested', 'note', (gap) => `Upper sleeve is ${gap} narrower than any you have worn comfortably. That is a comparison with your tees, not a limit.`);

  const armhole = value('armhole');
  const armholes = references.filter((r) => isComparable(r, 'armhole')).map((r) => r.measurements.armhole!.cm);
  if (armhole !== null && armholes.length) {
    const [low, high] = [Math.min(...armholes), Math.max(...armholes)];
    if (armhole < low) risks.push({ code: 'armhole_shallow', region: 'upperBack', severity: 'note', verified: false, text: `Armhole is ${formatLength(tidy(low - armhole), unit)} shallower than any you have worn.` });
    if (armhole > high) risks.push({ code: 'armhole_deep', region: 'upperBack', severity: 'note', verified: false, text: `Armhole is ${formatLength(tidy(armhole - high), unit)} deeper than any you have worn, so raising your arms may lift the hem.` });
  }
  return risks;
}
