import type { FitWord } from '@/sizing/types';
import { CORDED_WAISTBAND, DRAWN_WAISTBAND, FIT_ROOM, KIND_ROOM, USUAL_ROOM, isLettered, partsOf, type Parts, type Room, type RoomField } from './room';
import { LONG_SLEEVE_CM, fabricGroup, isComparable, isLongSleeved } from './score';
import { REGION_OF, TOLERANCE, isOnLegs } from './settings';
import type { EngineContext, FabricGroup, GarmentField, GarmentInput, ReferenceGarment, Target } from './types';

export type Targets = Partial<Record<RoomField, Target>>;

export const roomField = (field: GarmentField, long: boolean): RoomField => (field === 'sleeveLength' && long ? 'longSleeve' : field);

/** Cut wide on purpose. Its width is a matter of looks, as long as it is not too small. */
export const isCutWide = (g: GarmentInput): boolean => g.fit === 'relaxed' || g.fit === 'oversized';
/** Its waistband is pulled together or stretched to fit, so it may lie narrower than the body. */
export const hasDrawnWaist = (g: GarmentInput): boolean => isOnLegs(g.category) && (!!g.drawn || isLettered(g.label));
const widened = (t: Target, by: number): Target => (by ? { ...t, max: t.max + by, sd: Math.hypot(t.sd, by / 4), forLookCm: by } : t);
const shifted = (t: Target, by: number, sd = 0): Target => ({ ...t, min: t.min + by, max: t.max + by, sd: sd ? Math.hypot(t.sd, sd) : t.sd });

/** Several answers to one question become one. The surer an answer, the more it counts, and the surest gives its name. */
function blend(answers: Target[]): Target | undefined {
  if (answers.length < 2) return answers[0];
  let [weight, min, max, best] = [0, 0, 0, answers[0]!];
  for (const t of answers) {
    const w = 1 / (t.sd * t.sd);
    weight += w;
    min += w * t.min;
    max += w * t.max;
    if (t.sd < best.sd) best = t;
  }
  return { min: min / weight, max: max / weight, sd: Math.max(0.5, 1 / Math.sqrt(weight)), from: best.from };
}

// The usual room on a body --------------------------------------------------------------
function around(rooms: Room[], parts: Parts): Target | undefined {
  return blend(rooms.flatMap(({ of, share, add, sd }): Target[] => {
    const part = parts[of];
    return part ? [{ min: share * part.cm + add[0], max: share * part.cm + add[1], sd: Math.hypot(sd, share * part.sd), from: part.from }] : [];
  }));
}
const usualFor = (category: string, parts: Parts, kind?: GarmentInput['kind']): Targets => {
  const out: Targets = {};
  const more = kind && category === 'jacket' ? KIND_ROOM[kind] : {};
  for (const [field, rooms] of Object.entries(USUAL_ROOM[category] ?? {}) as [RoomField, Room[]][]) {
    // How long a coat should be is a matter of taste, so only the coats a person owns say it.
    if (kind === 'coat' && (field === 'backLength' || field === 'frontLength')) continue;
    const t = around(rooms, parts);
    const [low, high] = more[field] ?? [0, 0];
    if (t) out[field] = { ...t, min: t.min + low, max: t.max + high };
  }
  return out;
};

// The pieces they own -------------------------------------------------------------------
const MOST_LIKED = 7;
/** What the owned pieces of one kind say about each part. One that felt slightly loose says that a little less is wanted. */
function fromWardrobe(category: string, ctx: EngineContext, group: FabricGroup | null, without: string | null, kind: GarmentInput['kind'] = null): Targets {
  const said: Partial<Record<RoomField, { want: number; sd: number; liked: number | null }[]>> = {};
  for (const r of ctx.references) {
    if (r.category !== category || (r.kind ?? null) !== kind || r.id === without) continue;
    const long = isLongSleeved(r);
    const other = group !== null && fabricGroup(r.stretch) !== null && fabricGroup(r.stretch) !== group ? 1 : 0;
    for (const field of Object.keys(r.measurements) as GarmentField[]) {
      const give = TOLERANCE[field];
      if (!give || !isComparable(r, field) || (long && field === 'sleeveOpening')) continue;
      const felt = feltAt(r, field);
      if (!felt) continue;
      const cm = r.measurements[field]!.cm;
      const want = cm - felt.rating * 0.6 * (felt.rating > 0 ? give.above : give.below);
      (said[roomField(field, long)] ??= []).push({ want, sd: Math.hypot(felt.sd, other), liked: felt.rating === 0 ? cm : null });
    }
  }
  const out: Targets = {};
  for (const [field, list] of Object.entries(said) as [RoomField, { want: number; sd: number; liked: number | null }[]][]) {
    const give = TOLERANCE[field === 'longSleeve' ? 'sleeveLength' : field]!;
    const weight = list.reduce((a, x) => a + 1 / x.sd ** 2, 0);
    const middle = list.reduce((a, x) => a + x.want / x.sd ** 2, 0) / weight;
    const liked = list.flatMap((x) => (x.liked === null ? [] : [x.liked]));
    // Two pieces that both feel right span a range. One piece gets a little room on either side.
    out[field] = { min: Math.min(middle - 0.4 * give.below, ...liked), max: Math.max(middle + 0.4 * give.above, ...liked), sd: Math.hypot(0.5, 1 / Math.sqrt(weight)), from: 'wardrobe' };
  }
  return out;
}
/**
 * How a part felt. Without a word about that part, a piece they like as a whole counts as right there, only less surely.
 * How much more room a tight piece needed is a guess, but a small one. Were it larger, a tight piece would ask for less than one that felt right.
 */
function feltAt(r: ReferenceGarment, field: GarmentField): { rating: number; sd: number } | null {
  const region = REGION_OF[field];
  const rating = region && r.feedback[region];
  if (rating !== undefined) return { rating, sd: 0.8 + 0.2 * Math.abs(rating) };
  if (r.overall !== null) return r.overall >= MOST_LIKED ? { rating: 0, sd: 1.3 } : null;
  return Object.keys(r.feedback).length ? null : { rating: 0, sd: 1.8 };
}

// What fits this person -------------------------------------------------------------------
/** The parts where a taste in tees says something about another garment. */
const ALIKE: GarmentField[] = ['shoulder', 'chest', 'waist', 'hem', 'frontLength', 'sleeveLength'];
/** A body to compare the usual room of two garments on, where nobody measured one. The medium of the charts in `room.ts`. */
const MEDIUM = partsOf({ fullChestCm: 99.5, naturalWaistCm: 84, seatCm: 103, heightCm: 178 });
const middle = (t: Target): number => (t.min + t.max) / 2;

const wideRoom = (fit: GarmentInput['fit']): Partial<Record<RoomField, number>> => (fit === 'relaxed' || fit === 'oversized' ? FIT_ROOM[fit] : {});

/** The trial ranges as they stand, or null where the person has none for this fabric. Only a piece that is cut wide on purpose may be wider. */
export function ownRanges(ctx: EngineContext, fabric: FabricGroup, fit: GarmentInput['fit'] = null): Targets | null {
  const bands = ctx.settings.bands[fabric];
  if (!bands) return null;
  const out: Targets = {};
  const extra = wideRoom(fit);
  for (const [field, b] of Object.entries(bands) as [GarmentField, { min: number; max: number }][]) {
    out[roomField(field, b.max >= LONG_SLEEVE_CM)] = widened({ min: b.min, max: b.max, sd: 0.5, from: 'trial_ranges' }, extra[field] ?? 0);
  }
  return out;
}

/**
 * The taste in tees, carried over: as much more or less room as this garment usually has over a tee.
 * Each end moves by itself, because a coat or a shirt may differ more in width than a tee and still be right.
 */
function fromTees(category: string, ctx: EngineContext, group: FabricGroup | null, parts: Parts, usual: Targets, kind: GarmentInput['kind']): Targets {
  const tees = (group && ownRanges(ctx, group)) || ownRanges(ctx, 'low') || ownRanges(ctx, 'medium') || (category === 'tshirt' ? {} : fromWardrobe('tshirt', ctx, group, null));
  const out: Targets = {};
  if (!Object.keys(tees).length) return out;
  const [here, there] = parts.chest && parts.height ? [usual, category === 'tshirt' ? usual : usualFor('tshirt', parts)] : [usualFor(category, MEDIUM, kind), usualFor('tshirt', MEDIUM)];
  const carry = (field: RoomField, tee: GarmentField) => {
    const [t, mine, theirs] = [tees[tee], here[field], there[tee as RoomField]];
    if (!t || !mine || !theirs) return;
    const [min, max, mid] = [t.min + mine.min - theirs.min, t.max + mine.max - theirs.max, middle(t) + middle(mine) - middle(theirs)];
    out[field] = { ...t, min: Math.min(min, mid), max: Math.max(max, mid), sd: Math.hypot(t.sd, 1.2), from: 'tees' };
  };
  for (const field of ALIKE) carry(field, field);
  carry('backLength', 'frontLength');
  return out;
}

const STRETCHY_PARTS: RoomField[] = ['chest', 'waist', 'hem', 'shoulder', 'trouserWaistband', 'hip', 'thigh'];

/**
 * The range for every part of this kind of garment, from the pieces like it in the wardrobe, the taste in tees, and the body with the usual room.
 * A slim cut is meant to have less room, so its ranges are lower. A body knows nothing of taste, so there the cut counts in full, and half where the person has shown what they like.
 * A wide cut leaves the lower end where it is and only allows for more.
 */
export function targetsFor(g: GarmentInput, ctx: EngineContext, group: FabricGroup | null, parts: Parts): Targets {
  const slim: Partial<Record<RoomField, number>> = g.fit && !isCutWide(g) ? FIT_ROOM[g.fit as FitWord] : {};
  const extra = wideRoom(g.fit);
  const kind = g.kind ?? null;
  const usual = usualFor(g.category, parts, kind);
  if (hasDrawnWaist(g)) usual.trouserWaistband = around([isLettered(g.label) ? DRAWN_WAISTBAND : CORDED_WAISTBAND], parts);
  const owned = fromWardrobe(g.category, ctx, group, g.id, kind);
  const tees = isOnLegs(g.category) ? {} : fromTees(g.category, ctx, group, parts, usual, kind);
  const out: Targets = {};
  for (const field of new Set([...Object.keys(usual), ...Object.keys(owned), ...Object.keys(tees)]) as Set<RoomField>) {
    const by = slim[field] ?? 0;
    const t = blend([owned[field], tees[field]].flatMap((x) => (x ? [shifted(x, by / 2, by / 2)] : [])).concat(usual[field] ? [shifted(usual[field]!, by)] : []));
    if (t) out[field] = widened(t, extra[field] ?? 0);
  }
  if (g.stretch === 'high') for (const field of STRETCHY_PARTS) if (out[field]) out[field] = { ...shifted(out[field]!, 0, 0.8), min: out[field]!.min - 2 };
  return out;
}
