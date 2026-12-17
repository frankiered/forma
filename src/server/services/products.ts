import type { z } from 'zod';
import { categoryField, type CategoryId } from '@/domain/categories';
import { bodyRangeSchema, measurementRowsSchema, productInputSchema, type MeasurementRowInput, type ProductInputData } from '@/domain/schemas';
import { isGarmentField, type Cut, type GarmentInput, type HemType, type Landmark, type Method, type Reliability, type Stretch, type Unit } from '@/engine/types';
import { tidy, toCm } from '@/engine/units';
import { adapterFor } from '@/retailers';
import { isDrawn, jacketKind, sleevesOf } from '@/sizing/model.kinds';
import type { Db } from '../db/db';
import { camel, change, hold, insert, lock, remove, touch } from '../db/rows';
import type { Availability, ParsedBodyRange, ParsedProduct, Rejection } from '../import/types';
import { checkAddress } from '../net/check';
import { FetchProblem } from '../net/problem';
import { outlookFor, stretchOf, type Looked, type Outlook } from './expect';
import { Problem, gone } from './problem';

export interface ProductMeasurement {
  id: string; size: string; field: string; cm: number; originalValue: number; originalUnit: Unit; method: Method; landmark: Landmark; reliability: Reliability;
  origin: 'import' | 'paste' | 'manual' | 'ai'; chosen: boolean; excerpt: string; sourceUrl: string; country: string; fetchedAt: string;
}
export interface ProductVariant { colour: string; size: string; length: string; price: number | null; currency: string; availability: Availability; note: string; sourceUrl: string; gtin: string; colourCode: string; fetchedAt: string }
export interface Evidence { field: string; value: string; excerpt: string; sourceUrl: string; reliability: Reliability; origin: 'import' | 'ai'; fetchedAt: string }
export interface Disagreement { field: string; settled: boolean; usedId: string | null; options: ProductMeasurement[] }
export interface ResolvedSize { measurements: Record<string, ProductMeasurement>; conflicts: string[]; disagreements: Disagreement[] }
export interface Product {
  id: string; version: number; createdAt: string; updatedAt: string; canonicalUrl: string | null; retailer: string; brand: string; title: string; reference: string; styleCode: string; season: string; category: CategoryId;
  country: string; currency: string; composition: string; stretch: Stretch; cut: Cut; hemType: HemType; fitText: string; condition: 'new' | 'used' | 'unknown'; seller: string | null; sold: boolean;
  imageUrl: string | null; images: string[]; notes: string; edited: string[]; importNotes: { notes: string[]; rejected: Rejection[] }; chosen: { colour: string; size: string } | null; fetchedAt: string | null;
  variants: ProductVariant[]; measurements: ProductMeasurement[]; bodyRanges: (ParsedBodyRange & { sourceUrl: string; fetchedAt: string })[]; evidence: Evidence[];
  sizes: string[]; resolved: Record<string, ResolvedSize>;
}

// Sizes ---------------------------------------------------------------------------
const SIZE_ORDER = ['XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL'];
export function compareSizes(a: string, b: string): number {
  const [x, y] = [a, b].map((s) => SIZE_ORDER.indexOf(s.toUpperCase().split(/[\s(/-]/)[0]!));
  if (x! >= 0 && y! >= 0 && x !== y) return x! - y!;
  return a.localeCompare(b, 'en', { numeric: true });
}
/** "M Short" and "M" are two sizes. */
export const sizeName = (v: { size: string; length?: string }): string => [v.size, v.length].filter(Boolean).join(' ');
/** The size to start from when no numbers can rank them: your usual one if the shop lists it, else the first. */
export const startingSize = (sizes: string[], usual: string): string | undefined => sizes.find((s) => s.toLowerCase() === usual.trim().toLowerCase()) ?? sizes[0];

type SizedParts = { variants: { size: string; length?: string }[]; measurements: { size: string }[]; bodyRanges: { size: string }[] };
function sizesOf(p: SizedParts): string[] {
  const sold = new Set(p.variants.map(sizeName));
  // A chart that says M speaks for M Regular, so that is not a size of its own.
  const charted = [...p.measurements, ...p.bodyRanges].map((x) => x.size).filter((s) => !sold.has(`${s} Regular`));
  return [...new Set([...sold, ...charted])].filter(Boolean).sort(compareSizes);
}
const rowsFor = <T extends { size: string }>(rows: T[], size: string): T[] => {
  const own = rows.filter((r) => r.size === size);
  return own.length ? own : rows.filter((r) => `${r.size} Regular` === size);
};

// Which number counts ---------------------------------------------------------------
/** Two readings this close are the same measurement rounded differently. */
const SAME_WITHIN_CM = 0.3;
// What you typed beats what a page said. Measuring the garment yourself beats both.
const TRUST: Reliability[] = ['owner_measured', 'manual', 'retailer_product', 'retailer_generic'];

/** Picks one value per field and keeps every disagreement visible. A number from a chat counts only once you have picked it. */
export function resolveMeasurements(all: ProductMeasurement[]): ResolvedSize {
  const rows = all.filter((r) => r.origin !== 'ai' || r.chosen);
  const out: ResolvedSize = { measurements: {}, conflicts: [], disagreements: [] };
  for (const field of new Set(rows.map((r) => r.field))) {
    const options = rows.filter((r) => r.field === field).sort((a, b) => TRUST.indexOf(a.reliability) - TRUST.indexOf(b.reliability));
    const spread = (list: ProductMeasurement[]) => Math.max(...list.map((r) => r.cm)) - Math.min(...list.map((r) => r.cm));
    const chosen = options.find((r) => r.chosen);
    const best = options.filter((r) => r.reliability === options[0]!.reliability);
    const used = chosen ?? (spread(best) <= SAME_WITHIN_CM ? best[0]! : null);
    if (used) out.measurements[field] = used;
    else out.conflicts.push(field);
    if (spread(options) > SAME_WITHIN_CM) out.disagreements.push({ field, settled: !!used, usedId: used?.id ?? null, options });
  }
  return out;
}
/** Sizes, and the numbers that count for each of them. */
export function resolveSizes(p: SizedParts & { measurements: ProductMeasurement[] }): Pick<Product, 'sizes' | 'resolved'> {
  const sizes = sizesOf(p);
  return { sizes, resolved: Object.fromEntries(sizes.map((s) => [s, resolveMeasurements(rowsFor(p.measurements, s))])) };
}

/** As much of a product as it takes to say how it fits. */
export type Wearable = Pick<Product, 'stretch' | 'cut' | 'hemType' | 'resolved'> & Looked & { /** The list named no size, so `sizes` are the ones that are usual and not ones that can be bought. */ assumed?: true };
const outlooks = new WeakMap<object, Outlook>();
/** Worked out once for a piece, because all of its sizes go together. */
export function outlookOf(p: Wearable): Outlook {
  const before = outlooks.get(p);
  if (before) return before;
  const now = outlookFor(p);
  outlooks.set(p, now);
  return now;
}

/** What the engine is told about one size: the numbers of this piece, and apart from them what was worked out. */
export function sizeInput(p: Wearable, size: string): GarmentInput {
  const resolved = p.resolved[size];
  const measurements: GarmentInput['measurements'] = {};
  for (const [field, m] of Object.entries(resolved?.measurements ?? {})) {
    if (isGarmentField(field)) measurements[field] = { cm: m.cm, method: m.method, landmark: m.landmark, reliability: m.reliability };
  }
  const { signs, bySize } = outlookOf(p);
  const expected = bySize.get(size);
  return {
    id: size, label: size, category: p.category, ...stretchOf(p.stretch, signs), cut: p.cut, hemType: p.hemType, composition: p.composition,
    measurements, conflicts: (resolved?.conflicts ?? []).filter(isGarmentField), fit: signs.fit, advice: signs.advice, ...(['tshirt', 'polo'].includes(p.category) && sleevesOf(p.category, p.title) === 'long' ? { longSleeve: true } : {}),
    ...(jacketKind(p.category, p.title) ? { kind: jacketKind(p.category, p.title) } : {}), ...(isDrawn(p.category, p.title) ? { drawn: true } : {}), ...(expected ? { expected } : {}),
  };
}

// Reading ---------------------------------------------------------------------------
async function load(db: Db, ids?: string[]): Promise<Product[]> {
  const parts = async <T>(table: string, order: string) =>
    (await db.query(`select * from ${table}${ids ? ' where product_id = any($1::uuid[])' : ''} order by ${order}`, ids ? [ids] : [])).map((r) => camel<T & { productId: string }>(r));
  const rows = (await db.query(`select * from products${ids ? ' where id = any($1::uuid[])' : ''} order by updated_at desc, seq desc`, ids ? [ids] : [])).map((r) => camel<Product>(r));
  if (!rows.length) return [];
  const measurements = await parts<ProductMeasurement>('product_measurements', 'fetched_at desc, seq');
  const variants = await parts<ProductVariant>('product_variants', 'seq');
  const bodyRanges = await parts<Product['bodyRanges'][number]>('product_body_ranges', 'seq');
  const evidence = await parts<Evidence>('product_evidence', 'seq');
  return rows.map((p) => {
    const own = <T extends { productId: string }>(list: T[]) => list.filter((x) => x.productId === p.id);
    const mine = { measurements: own(measurements), variants: own(variants), bodyRanges: own(bodyRanges) };
    return { ...p, importNotes: { ...{ notes: [], rejected: [] }, ...p.importNotes }, ...mine, evidence: own(evidence), ...resolveSizes(mine) };
  });
}
export const listProducts = (db: Db): Promise<Product[]> => load(db);
export async function findProduct(db: Db, id: string): Promise<Product | null> {
  return (await load(db, [id]))[0] ?? null;
}
export async function getProduct(db: Db, id: string): Promise<Product> {
  const p = await findProduct(db, id);
  if (!p) throw gone('product');
  return p;
}
export const productAt = async (db: Db, url: string): Promise<string | null> => (await db.query<{ id: string }>('select id from products where canonical_url = $1', [url]))[0]?.id ?? null;

/** An address a shop page may have, written the one way every import writes it. */
export function canonicalAddress(raw: string): { url: URL; canonical: string } {
  try {
    const url = checkAddress(raw.trim());
    return { url, canonical: adapterFor(new URL(url)).canonical(new URL(url)) };
  } catch (error) {
    if (error instanceof FetchProblem) throw new Problem('invalid', error.message);
    throw error;
  }
}

// Writing ---------------------------------------------------------------------------
export async function createProduct(db: Db, input: ProductInputData): Promise<Product> {
  const { price, colour, url, ...p } = productInputSchema.parse(input);
  // Stored the same way an import would store it, so a later import finds this product.
  const canonicalUrl = url && canonicalAddress(url).canonical;
  await lock(db, 'products');
  const existing = canonicalUrl && (await productAt(db, canonicalUrl));
  if (existing) return getProduct(db, existing);
  // Whatever you typed counts as your own correction and survives a later import.
  const edited = (['title', 'brand', 'reference', 'composition', 'stretch', 'cut', 'hemType'] as const).filter((k) => input[k] !== undefined && input[k] !== '' && input[k] !== 'unknown');
  const [row] = await insert<{ id: string }>(db, 'products', [{ ...p, canonicalUrl, edited }]);
  if (price !== null || colour) await insert(db, 'product_variants', [{ productId: row!.id, colour, price, currency: p.currency, note: 'Entered by hand', sourceUrl: canonicalUrl ?? '' }]);
  return getProduct(db, row!.id);
}

type Patch = Partial<Omit<z.output<typeof productInputSchema>, 'url' | 'price' | 'colour'>> & { chooseMeasurementId?: string; version: number };
export async function updateProduct(db: Db, id: string, { version, chooseMeasurementId, ...patch }: Patch, view: (p: Product) => unknown = (p) => p): Promise<Product> {
  await hold(db, 'products', id, version, 'product', async () => view(await getProduct(db, id)));
  const current = await getProduct(db, id);
  if (chooseMeasurementId) {
    const pick = current.measurements.find((m) => m.id === chooseMeasurementId);
    if (!pick) throw gone('measurement');
    await db.query('update product_measurements set chosen = (id = $1) where product_id = $2 and size = $3 and field = $4', [pick.id, id, pick.size, pick.field]);
  }
  await change(db, 'products', id, { ...patch, edited: [...new Set([...current.edited, ...Object.keys(patch)])] });
  return getProduct(db, id);
}
export const removeProduct = (db: Db, id: string): Promise<void> => remove(db, 'products', id, 'product');

/** Stores typed or pasted numbers beside whatever the shop published. An empty value removes your own entry. */
export async function setMeasurements(db: Db, id: string, input: MeasurementRowInput[]): Promise<Product> {
  const rows = measurementRowsSchema.parse(input);
  const product = await getProduct(db, id);
  const entries = rows.flatMap((r) => {
    const field = categoryField(product.category, r.field);
    // A pasted chart may carry rows this kind of garment has no place for. The screen lists them before saving.
    if (!field && r.origin === 'paste') return [];
    if (!field) throw new Problem('invalid', `${r.field} is not a measurement for this category.`);
    if (r.loop && !field.loop) throw new Problem('invalid', `${field.label} is a straight distance, so it cannot be halved from a circumference.`);
    return [r];
  });
  const about = JSON.stringify([...new Map(entries.map((r) => [`${r.size}/${r.field}`, { size: r.size, field: r.field, typed: entries.some((x) => x.size === r.size && x.field === r.field && x.value !== null) }])).values()]);
  const cells = 'jsonb_to_recordset($2::jsonb) as x(size text, field text, typed boolean)';
  const same = 'm.product_id = $1 and m.size = x.size and m.field = x.field';
  await db.query(`delete from product_measurements m using ${cells} where ${same} and m.origin in ('manual', 'paste')`, [id, about]);
  // A number you enter now replaces an earlier choice between the page's numbers.
  await db.query(`update product_measurements m set chosen = false from ${cells} where ${same} and x.typed and m.chosen`, [id, about]);
  await insert(db, 'product_measurements', entries.filter((r) => r.value !== null).map((r) => ({
    productId: id, size: r.size, field: r.field, cm: tidy(toCm(r.value!, r.unit) / (r.loop ? 2 : 1)), originalValue: r.value, originalUnit: r.unit, method: r.loop ? 'circumference_halved' : r.method,
    landmark: r.landmark, reliability: r.reliability, origin: r.origin, excerpt: r.excerpt, sourceUrl: product.canonicalUrl ?? '', country: product.country,
  })));
  await touch(db, 'products', id);
  return getProduct(db, id);
}

export async function setBodyRanges(db: Db, id: string, input: unknown[]): Promise<Product> {
  const rows = input.map((r) => {
    const parsed = bodyRangeSchema.safeParse(r);
    if (!parsed.success) throw new Problem('invalid', 'One row of that size chart cannot be read. Check that each range has two lengths, the smaller one first.');
    return parsed.data;
  });
  if (!(await touch(db, 'products', id)).length) throw gone('product');
  await db.query("delete from product_body_ranges where product_id = $1 and origin = 'paste'", [id]);
  await insert(db, 'product_body_ranges', rows.map((r) => ({ productId: id, ...r, origin: 'paste' })));
  return getProduct(db, id);
}

/**
 * Creates or refreshes a product from a page. Store facts are replaced, your own corrections are not.
 * `into` is the product the page was read for. It keeps its address even when the shop now answers from another one.
 */
export async function saveImported(db: Db, p: ParsedProduct, chosen: Product['chosen'] = null, into: string | null = null): Promise<string> {
  await lock(db, 'products');
  const existing = (await db.query<{ id: string; edited: string[] }>(`select id, edited from products where ${into ? 'id' : 'canonical_url'} = $1 for update`, [into ?? p.url]))[0];
  const yours = new Set(existing?.edited ?? []);
  const facts = {
    title: p.title, brand: p.brand, reference: p.reference, country: p.country, currency: p.currency, composition: p.composition, cut: p.cut, hemType: p.hemType,
  };
  const row = {
    ...Object.fromEntries(Object.entries(facts).filter(([k]) => !yours.has(k))),
    retailer: p.retailer, fitText: p.fitText, imageUrl: p.imageUrl, images: p.images ?? [], styleCode: p.styleCode ?? '', season: p.season ?? '', condition: p.condition ?? 'unknown', seller: p.seller ?? null, sold: p.sold ?? false,
    importNotes: { notes: p.notes, rejected: p.rejected }, fetchedAt: p.fetchedAt, ...(chosen ? { chosen } : {}),
  };
  // The kind of garment is set once. A correction to it would otherwise be undone by the next read.
  const id = existing?.id ?? (await insert<{ id: string }>(db, 'products', [{ ...row, canonicalUrl: p.url, category: p.category }]))[0]!.id;
  if (existing) await change(db, 'products', id, row);

  await db.query("delete from product_evidence where product_id = $1 and origin = 'import'", [id]);
  await insert(db, 'product_evidence', p.evidence.map((e) => ({ productId: id, ...e, sourceUrl: p.url, country: p.country, fetchedAt: p.fetchedAt })));
  if (p.variants.length) {
    await db.query('delete from product_variants where product_id = $1', [id]);
    await insert(db, 'product_variants', p.variants.map(({ url, length = '', gtin = '', colourCode = '', ...v }) => ({ productId: id, ...v, length, gtin, colourCode, sourceUrl: url, fetchedAt: p.fetchedAt })), 'skip');
  }
  // A page read without its size table must not wipe numbers that an earlier read did find.
  const sizes = [...new Set(p.measurements.map((m) => m.size))];
  if (sizes.length) {
    const before = await db.query<{ size: string; field: string; cm: number; chosen: boolean }>("delete from product_measurements where product_id = $1 and size = any($2::text[]) and origin = 'import' returning size, field, cm, chosen", [id, sizes]);
    const picked = before.filter((m) => m.chosen);
    await insert(db, 'product_measurements', p.measurements.map((m) => ({
      productId: id, ...m, origin: 'import', chosen: picked.some((x) => x.size === m.size && x.field === m.field && x.cm === m.cm), sourceUrl: p.url, country: p.country, fetchedAt: p.fetchedAt,
    })));
  }
  if (p.bodyRanges.length) {
    await db.query("delete from product_body_ranges where product_id = $1 and origin = 'import'", [id]);
    await insert(db, 'product_body_ranges', p.bodyRanges.map((b) => ({ productId: id, ...b, origin: 'import', sourceUrl: p.url, fetchedAt: p.fetchedAt })));
  }
  return id;
}
