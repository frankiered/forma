import type { BodyReference, EngineSettings, Flag, GarmentInput, HemType, ShapeMetrics } from './types';
import { tidy } from './units';

const width = (g: GarmentInput, field: 'chest' | 'waist' | 'hem'): number | null => {
  const m = g.measurements[field];
  if (!m || m.landmark === 'different' || m.method === 'stretched' || g.conflicts.includes(field)) return null;
  return m.cm;
};

export function shapeMetrics(g: GarmentInput): ShapeMetrics {
  const [chest, waist, hem] = [width(g, 'chest'), width(g, 'waist'), width(g, 'hem')];
  return {
    taperPct: chest !== null && waist !== null ? tidy((100 * (chest - waist)) / chest) : null,
    hemSpreadCm: chest !== null && hem !== null ? tidy(hem - chest) : null,
    waistToHemCm: waist !== null && hem !== null ? tidy(hem - waist) : null,
  };
}

/** Twice the flat chest minus the relaxed full chest. A rough indicator, not ease at any one point. */
export function nominalChestDifference(g: GarmentInput, body: BodyReference): number | null {
  const chest = width(g, 'chest');
  return chest === null || body.fullChestCm === null ? null : tidy(2 * chest - body.fullChestCm);
}

/** Notes about outline. They never move the score, because the widths already did. */
export function shapeFlags(g: GarmentInput, settings: EngineSettings, preferred: HemType = 'straight'): Flag[] {
  const flags: Flag[] = [];
  const [waist, hem] = [width(g, 'waist'), width(g, 'hem')];
  const { hemSpreadCm } = shapeMetrics(g);
  const flared = hemSpreadCm !== null && hemSpreadCm > 0;
  const limit = settings.silhouetteWarning;

  if (limit && waist !== null && hem !== null && flared && waist >= limit.waistAtLeast && hem >= limit.hemAtLeast) {
    flags.push({
      code: 'poor_silhouette',
      severity: 'warning',
      text: 'Wide through the middle, wide at the hem, and wider at the hem than the chest. One tee you own with this shape looked poor on you. This is a provisional personal warning.',
    });
  } else if (flared) {
    flags.push({ code: 'hem_flare', severity: 'info', text: 'The hem is wider than the chest, so the body opens out instead of tapering.' });
  }

  const lean = preferred === 'unknown' ? '' : g.hemType === preferred ? ', which is your starting preference' : `. You lean toward ${preferred} hems${g.hemType === 'curved' ? ', but a curve alone is weak evidence' : ''}`;
  if (g.hemType === 'curved') {
    const scoop = g.measurements.scoopDepth ? '' : ' The scoop depth is unknown.';
    flags.push(
      flared
        ? { code: 'curved_and_flared', severity: 'warning', text: `A curved hem together with a flared body is the combination you want to avoid.${scoop}` }
        : { code: 'curved_hem', severity: 'info', text: `Curved hem${lean}.${scoop}` },
    );
  } else if (g.hemType === 'straight') {
    flags.push({ code: 'straight_hem', severity: 'info', text: `Straight hem${lean}.` });
  } else if (g.hemType === 'split') {
    flags.push({ code: 'split_hem', severity: 'info', text: `Split hem${lean}. None of your rated tees has one.` });
  }
  return flags;
}
