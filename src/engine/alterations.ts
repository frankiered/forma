import type { EngineContext, FieldScore, ScoredField, SizeEvaluation } from './types';
import { formatLength } from './units';

export interface Alteration {
  code: string;
  text: string;
}

/** Only what a tailor can take away from a tee that already fits the frame. Nothing is ever let out. */
export function suggestAlterations(e: SizeEvaluation, ctx: EngineContext): Alteration[] {
  const unit = ctx.unit ?? 'cm';
  const scenario = e.scenarios.find((s) => s.verdict === e.verdict) ?? e.scenarios[0];
  if (!scenario || e.scenarios.length !== 1) return [];
  const get = (f: ScoredField): FieldScore | undefined => scenario.fields.find((x) => x.field === f);
  const [shoulder, chest, waist, hem] = [get('shoulder'), get('chest'), get('waist'), get('hem')];
  const frameOk = !!shoulder && !!chest && shoulder.direction !== 'below' && chest.direction !== 'below' && shoulder.distanceCm <= 1 && chest.distanceCm <= 2;
  if (!frameOk) return [];

  const out: Alteration[] = [];
  const over = (f: FieldScore | undefined, min: number, max: number) => !!f && f.direction === 'above' && f.distanceCm >= min && f.distanceCm <= max;
  if (waist && over(waist, 1, 5)) {
    out.push({
      code: 'take_in_sides',
      text: `Pin the midsection first, up to ${formatLength(waist.distanceCm, unit)} flat in total, and leave enough hem width to clear your hips.${hem ? '' : ' The hem width is unknown, so measure it before cutting.'} Sit down and reach overhead while it is pinned. If nothing pulls, a tailor can take in the side seams. A tube-knit tee without side seams is not a good candidate.`,
    });
  }
  const front = get('frontLength');
  if (front && over(front, 1, 6)) {
    out.push({ code: 'shorten_body', text: `The body could be shortened by about ${formatLength(front.distanceCm, unit)}. Check it with your arms raised first, and expect a curved hem to lose its shape.` });
  }
  const sleeve = get('sleeveLength');
  if (sleeve && over(sleeve, 1, 4)) {
    out.push({ code: 'shorten_sleeves', text: `The sleeves could be shortened by about ${formatLength(sleeve.distanceCm, unit)}. The opening gets slightly wider as the cut moves up.` });
  }
  return out;
}
