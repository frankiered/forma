import type { Comparison } from '@/contract/v1';
import { categoryOf, isEngineField } from '@/domain/categories';
import { differences } from '@/engine/nearest';
import { rankSizes } from '@/engine/rank';
import type { SizeEvaluation } from '@/engine/types';
import { tidy } from '@/engine/units';
import type { Db } from '../db/db';
import { evaluateProduct, ownedFor, sizeView, summaryView } from './analysis';
import { scoring, titleOf, type Scoring } from './predictions';
import { Problem } from './problem';
import { getProduct, sizeInput, type Product } from './products';

/** Closer than this on the score from 0 to 100, and neither is called better. */
const MARGIN = 5;
interface Side { product: Product; size: string; evaluation: SizeEvaluation }

export async function compare(db: Db, ask: { a: string; sizeA: string; b: string; sizeB: string; tee?: string }): Promise<Comparison> {
  const ctx = await scoring(db);
  const sideOf = async (id: string, size: string): Promise<Side> => {
    const product = await getProduct(db, id);
    const evaluation = evaluateProduct(product, ctx).bySize.get(size);
    if (!evaluation) throw new Problem('invalid', `Size ${size} is not listed for ${product.title}.`);
    return { product, size, evaluation };
  };
  const [a, b] = [await sideOf(ask.a, ask.sizeA), await sideOf(ask.b, ask.sizeB)];
  const owned = ownedFor(ctx, a.evaluation, ask.tee) ?? ownedFor(ctx, b.evaluation);
  const view = (s: Side) => ({ product: summaryView(s.product, ctx), size: s.size, analysis: sizeView(s.product, s.size, s.evaluation, ctx, owned?.garment ?? null) });
  return { a: view(a), b: view(b), owned: owned && { garmentId: owned.garment.id, label: owned.reference.label }, ...judge(a, b, ctx), rows: rowsOf(a, b, owned?.garment.measurements ?? {}) };
}

function judge(a: Side, b: Side, ctx: Scoring): Pick<Comparison, 'better' | 'why'> {
  const same = a.product.id === b.product.id;
  if (same && a.size === b.size) return { better: 'neither', why: 'This is the same piece twice.' };
  const name = (s: Side) => (same ? `Size ${s.size}` : `${titleOf(s.product)} in ${s.size}`);
  const unscored = [a, b].find((s) => !s.evaluation.calibrated)?.evaluation;
  if (unscored) return { better: 'unclear', why: unscored.verdictReasons[0] ?? 'These cannot be scored, so this shows the plain measurements.' };
  const ranking = rankSizes([{ ...sizeInput(a.product, a.size), id: 'a' }, { ...sizeInput(b.product, b.size), id: 'b' }], ctx);
  const [first, second] = ranking.sizes;
  if (!first || !second || !ranking.closest || ranking.provisional) return { better: 'unclear', why: 'The two pages do not both publish enough to call one better.' };
  const [best, other] = first.id === 'a' ? [a, b] : [b, a];
  if (best.evaluation.verdict === 'skip') return { better: 'neither', why: `Neither looks right. ${name(best)} comes closer.` };
  if (first.restricted === second.restricted && (first.commonScore ?? 0) - (second.commonScore ?? 0) < MARGIN) return { better: 'neither', why: 'They should fit about the same. Choose by fabric, color or price.' };
  const reason = other.evaluation.verdict === best.evaluation.verdict ? best.evaluation.summary : other.evaluation.verdictReasons[0] ?? other.evaluation.summary;
  return { better: first.id === 'a' ? 'a' : 'b', why: `${name(best)} should fit you better. ${other.evaluation.verdict === best.evaluation.verdict ? '' : `${name(other)}: `}${reason}` };
}

/** Every measurement that either page or your own garment has. No difference is given for numbers taken between different points. */
function rowsOf(a: Side, b: Side, owned: Record<string, { cm: number }>): Comparison['rows'] {
  const [ia, ib] = [sizeInput(a.product, a.size), sizeInput(b.product, b.size)];
  const engine = new Map(differences(ia, ib).map((d) => [d.field as string, d]));
  const of = (s: Side, key: string) => s.product.resolved[s.size]?.measurements[key];
  const fields = new Map([...categoryOf(a.product.category).fields, ...categoryOf(b.product.category).fields].map((f) => [f.key, f.label]));
  return [...fields].flatMap(([field, label]) => {
    const [x, y] = [of(a, field), of(b, field)];
    if (!x && !y) return [];
    const comparable = !!x && !!y && (isEngineField(field) ? !!engine.get(field)?.comparable : x.landmark !== 'different' && y.landmark !== 'different');
    return [{ field, label, aCm: x?.cm ?? null, bCm: y?.cm ?? null, ownedCm: owned[field]?.cm ?? null, differenceCm: comparable ? tidy(x.cm - y.cm) : null, comparable }];
  });
}
