import { Area, Field, Select } from '@/components/ui/Field';
import { feel, RIDE_UP } from '@/domain/words';
import { REGION_LABELS } from '@/engine/settings';
import { REGIONS, type Region, type RegionRatings } from '@/engine/types';

const choices = (r: Region) => [['', 'Not rated'], ...[-3, -2, -1, 0, 1, 2, 3].map((n) => [String(n), feel(r, n)] as const)] as const;

/** One choice for each part, from far too tight to far too loose. Left alone means you did not notice. */
export function RatingFields({ value = {}, legend = 'How each part felt' }: { value?: RegionRatings; legend?: string }) {
  return (
    <fieldset className="group">
      <legend>{legend}</legend>
      <div className="fields">{REGIONS.map((r) => <Select key={r} label={REGION_LABELS[r]} name={`region-${r}`} defaultValue={value[r] ?? ''} options={choices(r)} />)}</div>
    </fieldset>
  );
}
export const readRatings = (f: Record<string, string>): RegionRatings =>
  Object.fromEntries(REGIONS.filter((r) => f[`region-${r}`]).map((r) => [r, Number(f[`region-${r}`])]));
export const readOverall = (text: string | undefined): number | null => (text ? Number(text.replace(',', '.')) : null);

/** Questions about moving in a piece, shared by a day of wear and an order that arrived. */
export function MovementFields() {
  return (
    <div className="fields">
      <Field label="Overall, out of 10" name="overall" type="number" min={0} max={10} step={0.1} />
      <Select label="Did it ride up?" name="rideUp" defaultValue="" options={[['', 'Not noticed'], ...RIDE_UP.map((r, i) => [String(i), r] as const)]} />
      <Field full label="Moving in it" hint="Reaching, sitting, driving" name="movement" maxLength={1000} />
      <Area label="Notes" name="notes" maxLength={2000} rows={3} />
    </div>
  );
}
export const readMovement = (f: Record<string, string>) => ({ ratings: readRatings(f), overall: readOverall(f.overall), rideUp: f.rideUp ? Number(f.rideUp) : null, movement: f.movement ?? '', notes: f.notes ?? '' });

export function RatingList({ ratings }: { ratings: RegionRatings }) {
  const rated = REGIONS.filter((r) => ratings[r] !== undefined);
  if (!rated.length) return <p className="soft">Not rated yet.</p>;
  return <dl className="pairs">{rated.map((r) => <div key={r}><dt>{REGION_LABELS[r]}</dt><dd className={Math.abs(ratings[r]!) > 1 ? 'care' : undefined}>{feel(r, ratings[r]!)}</dd></div>)}</dl>;
}
