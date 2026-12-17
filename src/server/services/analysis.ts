import type { z } from 'zod';
import type { Analysis, FieldView, Product as ProductView, ProductSummary, SizeAnalysis, fieldView } from '@/contract/v1';
import { categoryField, categoryOf, isEngineField } from '@/domain/categories';
import { closestIn, labelSize, type LabelAdvice, type LabelledPiece } from '@/domain/labelSize';
import { VERDICT, host } from '@/domain/words';
import { suggestAlterations } from '@/engine/alterations';
import { bodyChartGuidance } from '@/engine/bodyChart';
import { NO_RANGES, evaluateSize } from '@/engine/evaluate';
import { differences } from '@/engine/nearest';
import { rankSizes, type Ranking } from '@/engine/rank';
import { ENGINE_VERSION } from '@/engine/settings';
import { SCORED_FIELDS, type GarmentInput, type ReferenceGarment, type SizeEvaluation, type Verdict } from '@/engine/types';
import { tidy } from '@/engine/units';
import { storeById, storeFor } from '@/retailers';
import { toReference, type Garment } from './garments';
import type { Scoring } from './predictions';
import { sizeInput, startingSize, type Product } from './products';

/** Price and stock older than this are shown as old. */
export const FRESH_MS = 24 * 60 * 60_000;
export const isStale = (checkedAt: string | null): boolean => !checkedAt || Date.now() - Date.parse(checkedAt) > FRESH_MS;

export const storeOf = (retailer: string, url: string | null): { id: string; name: string } | null => {
  const store = storeById(retailer) ?? (url && URL.canParse(url) ? storeFor(new URL(url)) : undefined);
  if (store) return { id: store.id, name: store.name };
  return url ? { id: 'generic', name: host(url) } : null;
};

// One product -----------------------------------------------------------------------
export interface Evaluated { ranking: Ranking; bySize: Map<string, SizeEvaluation>; focus: string | undefined; /** The size to start with, where nothing is scored. */ label: LabelAdvice | null }
/** Every size, scored. `focus` is the size to talk about: the closest one, or your usual one when nothing can be ranked. */
export function evaluateProduct(p: Pick<Product, 'sizes' | 'resolved' | 'category' | 'stretch' | 'cut' | 'hemType' | 'composition'> & LabelledPiece, ctx: Scoring): Evaluated {
  const ranking = rankSizes(p.sizes.map((s) => sizeInput(p, s)), ctx);
  const ranked = new Map(ranking.sizes.map((s) => [s.id, s.evaluation]));
  const label = ctx.settings.calibratedCategories.includes(p.category) ? null : labelSize(p, ctx.labelBody, ctx.usualSize);
  return { ranking, label, bySize: new Map(p.sizes.map((s) => [s, ranked.get(s) ?? evaluateSize(sizeInput(p, s), ctx)])), focus: ranking.closest ?? label?.sizes[0] ?? startingSize(p.sizes, ctx.usualSize) };
}

/** Measured against what you own, or else read from the label. */
export const closestOf = (e: Evaluated): string | null => e.ranking.closest ?? closestIn(e.label);

const SPOKEN: Record<string, string> = { XS: 'the extra small', S: 'the small', M: 'the medium', L: 'the large', XL: 'the extra large' };
const spoken = (size: string): string => SPOKEN[size.toUpperCase()] ?? `size ${size}`;

const unscored = (p: Pick<Product, 'category' | 'cut' | 'stretch'>, reason: string): string => {
  if (p.category !== 'tshirt') return 'No size advice for this one.';
  if (p.cut === 'unusual') return 'This cut is not scored.';
  return reason === NO_RANGES ? 'Set your trial ranges first.' : 'This fabric is not scored.';
};

/** The line at the top of a product: what to do, then the one reason that matters most. */
export function advice(p: Pick<Product, 'category' | 'cut' | 'stretch'>, e: Evaluated, guidance: string | null): { headline: string; sentence: string; verdict: Verdict } {
  const { closest } = e.ranking;
  const evaluation = e.bySize.get(closest ?? e.focus ?? '');
  if (!evaluation) return { headline: 'No sizes are listed yet.', sentence: 'Add a size and its measurements, or read the page again.', verdict: 'insufficient' };
  const { verdict } = evaluation;
  const reason = evaluation.verdictReasons[0] ?? evaluation.summary;
  if (e.label) return { headline: `Start with ${e.label.spoken}.`, sentence: e.label.sentence, verdict };
  if (!evaluation.calibrated) return { headline: unscored(p, reason), sentence: reason, verdict };
  if (!closest) return { headline: 'Not enough is published to call it.', sentence: guidance ?? reason, verdict };
  return {
    verdict,
    headline: { strong: `Take ${spoken(closest)}.`, try_first: `Try ${spoken(closest)} first.`, skip: 'Leave this one.', insufficient: 'Not enough is published to call it.' }[verdict],
    sentence: verdict === 'strong' ? evaluation.compromise : verdict === 'skip' ? `${SPOKEN[closest.toUpperCase()] ? spoken(closest)[0]!.toUpperCase() + spoken(closest).slice(1) : `Size ${closest}`} comes closest. ${reason}` : reason,
  };
}

export const guidanceFor = (p: Product, ctx: Scoring): string | null => bodyChartGuidance(p.bodyRanges, ctx.body)?.text ?? null;

/** Price and stock over some variants. A product counts as sold out only when every variant says so. */
export function stockOf(variants: Product['variants'], sold = false): Pick<ProductSummary, 'priceFrom' | 'priceTo' | 'availability'> {
  const currency = variants.find((v) => v.price !== null)?.currency;
  const prices = variants.filter((v) => v.price !== null && v.currency === currency).map((v) => v.price!);
  const states = variants.map((v) => v.availability);
  return {
    priceFrom: prices.length ? Math.min(...prices) : null, priceTo: prices.length ? Math.max(...prices) : null,
    availability: sold ? 'out_of_stock' : states.includes('in_stock') ? 'in_stock' : states.length && states.every((s) => s === 'out_of_stock') ? 'out_of_stock' : 'unknown',
  };
}
const base = (p: Product) => ({
  id: p.id, version: p.version, createdAt: p.createdAt, updatedAt: p.updatedAt, title: p.title, brand: p.brand, store: storeOf(p.retailer, p.canonicalUrl), url: p.canonicalUrl, category: p.category, condition: p.condition, seller: p.seller,
  imageUrl: p.imageUrl, ...stockOf(p.variants, p.sold), currency: p.variants.find((v) => v.price !== null)?.currency || p.currency, checkedAt: p.fetchedAt, stale: isStale(p.fetchedAt),
});
export function summaryView(p: Product, ctx: Scoring, e = evaluateProduct(p, ctx)): ProductSummary {
  const { headline, verdict } = advice(p, e, guidanceFor(p, ctx));
  return { ...base(p), verdict, closestSize: closestOf(e), headline };
}

// One size ----------------------------------------------------------------------------
type Compared = Pick<z.output<typeof fieldView>, 'ownedCm' | 'differenceCm' | 'comparable'>;
/** The same measurement on a tee you own. No difference is given for two numbers taken between different points. */
export function compareWith(g: GarmentInput, field: string, cm: number | null, owned: Garment | null): Compared {
  const mine = owned?.measurements[field];
  if (!owned || !mine) return { ownedCm: null, differenceCm: null, comparable: false };
  const d = isEngineField(field) ? differences(g, toReference(owned)).find((x) => x.field === field) : undefined;
  const comparable = isEngineField(field) ? !!d?.comparable : cm !== null && mine.landmark !== 'different';
  return { ownedCm: mine.cm, comparable, differenceCm: comparable && cm !== null ? tidy(cm - mine.cm) : null };
}

function fieldViews(p: Product, size: string, e: SizeEvaluation, ctx: Scoring, owned: Garment | null): FieldView[] {
  const g = sizeInput(p, size);
  const found = p.resolved[size]?.measurements ?? {};
  const known = (key: string) => !!found[key] || !!owned?.measurements[key];
  return categoryOf(p.category).fields.filter((f) => known(f.key) || (e.calibrated && SCORED_FIELDS.includes(f.key as never))).map((f) => {
    const m = found[f.key];
    const cm = m?.cm ?? null;
    const scored = e.calibrated && (SCORED_FIELDS as readonly string[]).includes(f.key);
    const places = new Set(e.scenarios.map((s) => s.fields.find((x) => x.field === f.key)?.direction));
    const [place] = places;
    return {
      field: f.key, label: f.label, cm, landmark: m?.landmark ?? null, ...compareWith(g, f.key, cm, owned),
      bands: scored ? e.scenarios.flatMap((s) => {
        const band = ctx.settings.bands[s.fabric]?.[f.key as (typeof SCORED_FIELDS)[number]];
        return band ? [{ fabric: s.fabric, min: band.min, max: band.max }] : [];
      }) : [],
      position: !scored ? 'not_scored' as const : !place ? 'unknown' as const : places.size > 1 ? 'depends' as const : place,
    };
  });
}

export function sizeView(p: Product, size: string, e: SizeEvaluation, ctx: Scoring, owned: Garment | null): SizeAnalysis {
  const withheld = e.score !== null || e.scoreRange ? null : (e.scenarios.find((s) => s.withheldBecause.length)?.withheldBecause.join(' ') || e.verdictReasons[0] || 'Not enough is published.');
  return {
    size, verdict: e.verdict, verdictText: VERDICT[e.verdict], summary: e.summary, compromise: e.compromise, reasons: e.verdictReasons, score: e.score, scoreRange: e.scoreRange, withheldBecause: withheld, coverage: e.coverage,
    evidence: e.evidence, confidence: e.confidence, silhouette: e.silhouette,
    nearest: e.nearest && { garmentId: e.nearest.id, label: e.nearest.label, claim: e.nearest.claim, sameFabric: e.nearest.sameFabric },
    fields: fieldViews(p, size, e, ctx, owned), risks: e.risks.map(({ code, severity, text }) => ({ code, severity, text })), shape: e.flags.map((f) => f.text),
    missing: e.missingEvidence, alterations: suggestAlterations(e, ctx).map((a) => a.text),
  };
}

/** The tee to compare with: the one that was picked, else the closest one you own. */
export function ownedFor(ctx: Scoring, e: SizeEvaluation | undefined, tee?: string): { garment: Garment; reference: ReferenceGarment } | null {
  const garment = ctx.garments.find((g) => g.id === tee) ?? ctx.garments.find((g) => g.id === e?.nearest?.id);
  return garment ? { garment, reference: toReference(garment) } : null;
}

/** Asks the shop for what is missing. It says nothing about the person who asks. */
function questionFor(p: Product, size: string | undefined, e: SizeEvaluation | undefined): string {
  if (!size || !e) return '';
  const missing = categoryOf(p.category).fields.filter((f) => !p.resolved[size]?.measurements[f.key] && (SCORED_FIELDS as readonly string[]).includes(f.key)).map((f) => `${f.label.toLowerCase()} (${f.how.replace(/\.$/, '').toLowerCase()})`);
  const more = [...(p.stretch === 'unknown' ? ['Does the fabric stretch?'] : []), ...(p.hemType === 'unknown' ? ['Is the hem straight or curved?'] : [])];
  if (!missing.length && !more.length) return '';
  const lines = [`Hello. I am looking at ${p.title}${p.reference ? ` (${p.reference})` : ''} in size ${size}.`];
  if (missing.length) lines.push(`Could you lay one flat and measure it in centimeters: ${missing.join('; ')}?`);
  return [...lines, ...more, 'Thank you.'].join(' ');
}

export function analysisView(p: Product, ctx: Scoring, tee?: string): Analysis {
  const e = evaluateProduct(p, ctx);
  const focus = e.focus ? e.bySize.get(e.focus) : undefined;
  const bodyGuidance = guidanceFor(p, ctx);
  const owned = ownedFor(ctx, focus, tee);
  const open = e.focus ? (p.resolved[e.focus]?.disagreements ?? []).filter((d) => !d.settled).map((d) => `${categoryField(p.category, d.field)?.label ?? d.field}: two numbers disagree. Choose the one to believe.`) : [];
  return {
    calibrated: [...e.bySize.values()].some((x) => x.calibrated), engineVersion: ENGINE_VERSION, closestSize: closestOf(e), provisional: e.ranking.provisional, goodBuy: e.ranking.goodBuy,
    ...advice(p, e, bodyGuidance), sizes: [...e.bySize].map(([size, x]) => sizeView(p, size, x, ctx, owned?.garment ?? null)), notes: e.ranking.notes, unranked: e.ranking.unranked,
    bodyGuidance, settle: [...open, ...(focus?.calibrated ? focus.missingEvidence : [])], questionForShop: questionFor(p, e.focus, focus), owned: owned && { garmentId: owned.garment.id, label: owned.reference.label },
  };
}

// The whole product -----------------------------------------------------------------------
export function productView(p: Product, ctx: Scoring, tee?: string): ProductView {
  const label = (field: string) => categoryField(p.category, field)?.label ?? field;
  const inUse = new Set(Object.values(p.resolved).flatMap((r) => Object.values(r.measurements).map((m) => m.id)));
  return {
    ...base(p), reference: p.reference, styleCode: p.styleCode, composition: p.composition, stretch: p.stretch, cut: p.cut, hemType: p.hemType, fitText: p.fitText, notes: p.notes, country: p.country,
    images: p.images.length ? p.images : p.imageUrl ? [p.imageUrl] : [], colours: [...new Set(p.variants.map((v) => v.colour).filter(Boolean))], sizes: p.sizes,
    variants: p.variants.map((v) => ({ colour: v.colour, size: v.size, ...(v.length ? { length: v.length } : {}), price: v.price, currency: v.currency, availability: v.availability, note: v.note, url: v.sourceUrl, checkedAt: v.fetchedAt })),
    measurements: p.measurements.map((m) => ({
      id: m.id, size: m.size, field: m.field, label: label(m.field), cm: m.cm, originalValue: m.originalValue, originalUnit: m.originalUnit, method: m.method, landmark: m.landmark, reliability: m.reliability,
      origin: m.origin, chosen: m.chosen, inUse: inUse.has(m.id), excerpt: m.excerpt, sourceUrl: m.sourceUrl, fetchedAt: m.fetchedAt,
    })),
    disagreements: Object.entries(p.resolved).flatMap(([size, r]) => r.disagreements.map((d) => ({ size, field: d.field, label: label(d.field), settled: d.settled, optionIds: d.options.map((o) => o.id) }))),
    evidence: p.evidence.map((x) => ({ field: x.field, value: x.value, excerpt: x.excerpt, sourceUrl: x.sourceUrl, reliability: x.reliability, fetchedAt: x.fetchedAt, editedByYou: p.edited.includes(x.field) })),
    importNotes: p.importNotes.notes, leftOut: p.importNotes.rejected, measurable: categoryOf(p.category).fields.map((f) => ({ key: f.key, label: f.label, how: f.how, loop: !!f.loop })),
    chosen: p.chosen, analysis: analysisView(p, ctx, tee),
  };
}
