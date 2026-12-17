import type { BodyChartRow } from '@/engine/bodyChart';
import type { Field, Landmark, Reliability, Unit } from '@/engine/types';
import { isLoopField, parseLength, tidy, toCm } from '@/engine/units';
import type { ParsedBodyRange, ParsedMeasurement, Rejection } from './types';

export type ChartKind = 'garment_flat' | 'garment_loop' | 'body';
export type ChartQuestion = 'unit' | 'kind' | 'size';
export interface ChartOptions {
  unit?: Unit; kind?: ChartKind;
  /** The size a single list of values belongs to. */
  size?: string;
  knownSizes?: string[]; colour?: string; reliability?: Reliability; context?: string;
}
export interface ChartResult { measurements: ParsedMeasurement[]; bodyRanges: ParsedBodyRange[]; rejected: Rejection[]; questions: ChartQuestion[] }

// Most specific first. The landmark says whether the two end points are known to match the owner's.
const LABELS: [RegExp, Field | null, Landmark][] = [
  [/sleeve.*(center|centre|cb|neck)|raglan.*sleeve/i, 'sleeveLength', 'different'],
  [/sleeve (opening|hem)|cuff/i, 'sleeveOpening', 'similar'],
  [/arm circumference|arm width|bicep|upper ?(arm|sleeve)|sleeve (width|circumference)/i, 'upperSleeve', 'unknown'],
  [/sleeve.*from.*shoulder|shoulder.*to.*(cuff|sleeve)/i, 'sleeveLength', 'same'],
  [/sleeve length|length.*sleeve|^\W*((short|long) )?sleeves?\W*((cm|in|inch|inches)\W*)?$/i, 'sleeveLength', 'similar'],
  // Any other sleeve number is not one of ours. It must not fall through to the body rows below.
  [/sleeve/i, null, 'unknown'],
  [/armhole/i, 'armhole', 'unknown'],
  [/pit to pit|armpit to armpit|chest width|half chest|1\/2 chest/i, 'chest', 'same'],
  [/chest|bust/i, 'chest', 'similar'],
  [/across.*back/i, 'acrossBack', 'similar'],
  [/back width/i, 'shoulder', 'unknown'],
  [/(front|back|body|total|garment)? ?length.*from.*(high|side).*(shoulder|neck)|hps|shoulder to hem/i, 'frontLength', 'similar'],
  [/front length/i, 'frontLength', 'similar'],
  [/back length|center back|centre back/i, 'backLength', 'similar'],
  [/side length/i, 'sideLength', 'similar'],
  [/length.*from.*shoulder/i, 'frontLength', 'similar'],
  [/shoulder/i, 'shoulder', 'similar'],
  [/hem|bottom width|sweep/i, 'hem', 'similar'],
  [/20 ?cm below/i, 'waist', 'same'],
  [/waist|midsection|mid[ -]?width/i, 'waist', 'unknown'],
  [/neck (width|opening)|collar/i, 'collar', 'unknown'],
  [/length/i, 'frontLength', 'unknown'],
];
export function readLabel(label: string): { field: Field; landmark: Landmark } | null {
  const hit = LABELS.find(([re]) => re.test(label));
  return hit?.[1] ? { field: hit[1], landmark: hit[2] } : null;
}
const bodyMeasure = (label: string): BodyChartRow['measure'] | null =>
  /chest|bust/i.test(label) ? 'chest' : /waist/i.test(label) ? 'waist' : /hip|seat/i.test(label) ? 'hip' : /neck|collar/i.test(label) ? 'neck' : /height/i.test(label) ? 'height' : null;

/** Believable flat values for an adult tee, in cm. Outside this the number is a mistake or something else. */
const PLAUSIBLE: Partial<Record<Field, [number, number]>> = {
  shoulder: [30, 75], chest: [35, 85], waist: [30, 85], hem: [30, 85], frontLength: [45, 100], backLength: [45, 100], sideLength: [25, 75], centerFrontLength: [40, 95],
  sleeveLength: [8, 75], sleeveOpening: [7, 32], upperSleeve: [9, 35], collar: [12, 30], armhole: [13, 40], acrossBack: [28, 70], scoopDepth: [0.5, 20],
};
/** Above this a width can only be a full circumference. */
const FLAT_MAX: Partial<Record<Field, number>> = { chest: 75, waist: 75, hem: 75, sleeveOpening: 28, upperSleeve: 28 };

/**
 * A row is read one way for all its sizes. Its largest number shows that it goes around, unless half of its smallest would be too small for
 * anybody: then it is a flat row with one very large size.
 */
function goesAround(field: Field, row: number[]): boolean {
  const [low, high] = PLAUSIBLE[field] ?? [0, Infinity];
  const largest = Math.max(...row);
  return largest > (FLAT_MAX[field] ?? Infinity) && (largest > high || Math.min(...row) / 2 >= low);
}

const SIZE = /^(x{0,4}s|m|x{0,4}l|[2-5]xl|[2-5]xs|small|medium|large|one size|os)(\s*[(/-].*|\s+(short|tall|regular|long|slim))?$/i;
const EMPTY = /^[\s\-–—/.]*$|^n\/?a$/i;
const CM = /\bcms?\b|centimet/i;
const INCH = /\binch(es)?\b|\(in\)|(^|[\s,;|])in\.?($|\n)/i;

interface Grid { sizes: string[]; rows: { label: string; cells: string[] }[]; context: string; uneven?: string[] }

/** A heading row one cell short of the rows under it has lost its blank corner. Put it back, so nothing shifts sideways. */
function restoreCorner(rows: string[][], isSize: (s: string) => boolean): string[][] {
  return rows.map((r, i) => {
    const next = rows[i + 1];
    const heading = r.length >= 1 && next?.length === r.length + 1 && (r.every(isSize) || (isSize(next[0]!) && r.every((c) => readLabel(c))));
    return heading ? ['', ...r] : r;
  });
}

function splitLines(text: string): string[][] {
  const kept = text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim() && !/^[|\s:+-]+$/.test(l));
  // A leading tab is a blank first cell, unless every row of the table starts with one.
  const tabbed = kept.filter((l) => /\S.*\t|^\t/.test(l));
  const indented = tabbed.length > 0 && tabbed.every((l) => l.startsWith('\t'));
  const lines = kept.map((l) => (l.startsWith('\t') && !indented ? l : l.trim()));
  const by = (split: (l: string) => string[]) => lines.map((l) => split(l).map((c) => c.trim()));
  for (const [test, split] of [
    [/\t/, (l: string) => l.split('\t')],
    [/\|/, (l: string) => l.replace(/^\||\|$/g, '').split('|')],
    [/\S {2,}\S/, (l: string) => l.split(/ {2,}/)],
  ] as const) if (lines.filter((l) => test.test(l)).length >= 2) return by((l) => (test.test(l) ? split(l) : [l]));
  const commas = lines.map((l) => l.split(',').length - 1);
  if (commas.filter((n) => n >= 1 && n === Math.max(...commas)).length >= 2 && Math.max(...commas) >= 1) return by((l) => l.split(','));
  // Single spaces: trust a line only when its tail lines up with a row of sizes.
  const header = lines.find((l) => l.split(/\s+/).filter((w) => SIZE.test(w)).length >= 2);
  const count = header?.split(/\s+/).filter((w) => SIZE.test(w)).length ?? 0;
  if (header && count) {
    return by((l) => {
      const words = l.split(/\s+/);
      return words.length >= count && (l === header || (words.length > count && words.slice(-count).every((w) => parseLength(w)))) ? [words.slice(0, -count).join(' '), ...words.slice(-count)] : [l];
    });
  }
  return by((l) => [l]);
}

function toGrid(input: string[][], isSize: (s: string) => boolean, size: string | undefined): Grid | null {
  const rows = restoreCorner(input, isSize);
  const across = rows.findIndex((r) => r.length >= 2 && r.slice(1).some(isSize) && r.slice(1).every((c) => isSize(c) || EMPTY.test(c)));
  const outside = (used: (i: number) => boolean) => rows.filter((_, i) => !used(i)).flat().join('\n');
  if (across >= 0) {
    const data = (i: number) => i >= across && rows[i]!.length >= 2;
    const sizes = rows[across]!.slice(1);
    const found = rows.filter((_, i) => i > across && data(i));
    const fits = (r: string[]) => r.slice(1 + sizes.length).every((c) => EMPTY.test(c));
    return { sizes, rows: found.filter(fits).map((r) => ({ label: r[0]!, cells: r.slice(1) })), context: outside((i) => data(i) && i !== across), uneven: found.filter((r) => !fits(r)).map((r) => r.join(' ')) };
  }
  const first = rows.findIndex((r) => r.length >= 2 && isSize(r[0]!));
  if (first > 0 && rows[first - 1]!.length >= 2) {
    const header = rows[first - 1]!;
    const body = rows.slice(first).filter((r) => r.length >= 2 && isSize(r[0]!));
    const fits = (r: string[]) => r.slice(header.length).every((c) => EMPTY.test(c));
    const good = body.filter(fits);
    return { sizes: good.map((r) => r[0]!), rows: header.slice(1).map((label, i) => ({ label, cells: good.map((r) => r[i + 1] ?? '') })), context: outside((i) => i >= first), uneven: body.filter((r) => !fits(r)).map((r) => r.join(' ')) };
  }
  // A list of labels and values that belongs to one size.
  const pairs: Grid['rows'] = [];
  const rest: string[] = [];
  const flat = rows.map((r) => r.join(' '));
  for (let i = 0; i < flat.length; i++) {
    const line = flat[i]!;
    const inline = /^(.*?[a-z/)])\s*:?\s+(\d.*)$/i.exec(line);
    if (inline && readLabel(inline[1]!) && parseLength(inline[2]!)) pairs.push({ label: inline[1]!, cells: [inline[2]!] });
    else if (readLabel(line) && flat[i + 1] && parseLength(flat[i + 1]!)) pairs.push({ label: line, cells: [flat[++i]!] });
    else rest.push(line);
  }
  return pairs.length ? { sizes: [size ?? ''], rows: pairs, context: rest.join('\n') } : null;
}

function readRange(text: string): { min: number; max: number; unit: Unit | null } | null {
  const parts = text.split(/\s*(?:-|–|—|\bto\b)\s*/i);
  if (parts.length !== 2) return null;
  const [a, b] = parts.map((p) => parseLength(p!));
  return a && b && b.value >= a.value ? { min: a.value, max: b.value, unit: b.unit ?? a.unit } : null;
}

/**
 * Reads a size table, pasted or taken from a page. When the unit, the size, or whether the numbers
 * describe a body or a garment cannot be established, it returns the question instead of a guess.
 */
export function parseChart(input: string | string[][], options: ChartOptions = {}): ChartResult {
  const out: ChartResult = { measurements: [], bodyRanges: [], rejected: [], questions: [] };
  const isSize = (s: string) => SIZE.test(s.trim()) || !!options.knownSizes?.some((k) => k.toLowerCase() === s.trim().toLowerCase());
  const grid = toGrid(typeof input === 'string' ? splitLines(input) : input.map((r) => r.map((c) => c.trim())), isSize, options.size);
  if (!grid) return out;
  const context = `${options.context ?? ''}\n${grid.context}`;
  for (const what of grid.uneven ?? []) out.rejected.push({ what: what.slice(0, 120), why: 'This row has more numbers than the table has columns, so it does not line up.' });

  const colour = /colou?r\s*:\s*([a-z][a-z -]{1,30})/i.exec(context)?.[1]?.trim();
  if (colour && options.colour) {
    const [a, b] = [colour.toLowerCase(), options.colour.toLowerCase()];
    if (!a.includes(b) && !b.includes(a)) {
      out.rejected.push({ what: 'Whole chart', why: `It is for ${colour}, not ${options.colour}.` });
      return out;
    }
  }
  if (!grid.sizes.some(Boolean)) {
    out.questions.push('size');
    return out;
  }

  // Unit ------------------------------------------------------------------------
  const cells = grid.rows.flatMap((r) => r.cells.filter((c) => !EMPTY.test(c)).map((c) => ({ label: r.label, c })));
  // A number with a unit beside it, such as a model's height, says nothing about the table.
  const statement = context.replace(/\d+(?:[.,/]\d+)?\s*(?:cms?|centimet\w*|inch(?:es)?|in|")(?![a-z])/gi, ' ');
  const textUnit: Unit | null = CM.test(statement) === INCH.test(statement) ? null : CM.test(statement) ? 'cm' : 'in';
  const unitOf = (label: string, own: Unit | null): Unit | null => own ?? (/\(\s*cm\s*\)|\bcm\b/i.test(label) ? 'cm' : /\(\s*(in|inch|inches|")\s*\)|\binches\b/i.test(label) ? 'in' : (options.unit ?? textUnit));
  if (cells.some(({ label, c }) => (parseLength(c) || readRange(c)) && !unitOf(label, (parseLength(c) ?? readRange(c))!.unit))) {
    out.questions.push('unit');
    return out;
  }

  // Body or garment ---------------------------------------------------------------
  // "Multiply by two" is an instruction for flat numbers. "Multiplied by two" says it has already been done.
  const doubled = /\b(multiplying|multiplied|doubled)\b[^.]{0,40}\bby (two|2)\b|\b(are|been|is) doubled\b|garment circumference/i.test(context);
  const saysGarment = doubled || /\bgarments?('s)?,? (measure|measured|measurements?|dimensions?|specs?|flat|cm|in|inches)\b|\b(measured|laid|lay|lying) flat\b|\bflat measurements?|\b(product|item|finished) (measurements|dimensions)/i.test(context);
  const saysBody = /body (measurements?|size)|to fit\b|your (body|chest|waist)/i.test(context);
  const ranges = cells.filter(({ c }) => readRange(c)).length;
  let kind: ChartKind | 'garment' | null = options.kind ?? (doubled ? 'garment_loop' : saysGarment && !saysBody ? 'garment' : saysBody && !saysGarment ? 'body' : ranges * 2 >= cells.length && ranges ? 'body' : null);
  let deduced = false;
  if (!kind) {
    const large = cells.some(({ label, c }) => {
      const v = parseLength(c);
      return v && bodyMeasure(label) && /chest|bust|waist|hip/i.test(label) && toCm(v.value, unitOf(label, v.unit)!) > 75;
    });
    if (large) {
      out.questions.push('kind');
      return out;
    }
    kind = 'garment';
    deduced = true;
  }

  // Values ------------------------------------------------------------------------
  const best = new Map<string, number>();
  const trust: Landmark[] = ['same', 'similar', 'unknown', 'different'];
  for (const { label, cells: values } of grid.rows) {
    const around = readLabel(label);
    const loop = around && isLoopField(around.field) && kind !== 'garment_flat' && (kind === 'garment_loop' || goesAround(around.field, values.flatMap((raw) => {
      const v = parseLength(raw);
      return v ? [toCm(v.value, unitOf(label, v.unit)!)] : [];
    })));
    values.forEach((raw, i) => {
      const size = (grid.sizes[i] ?? '').trim().replace(/^(x*s|m|x*l|\dx[sl])$/i, (s) => s.toUpperCase());
      if (!size || EMPTY.test(raw)) return;
      const what = `${size}, ${label}: ${raw}`.slice(0, 120);
      if (options.knownSizes?.length && !options.knownSizes.some((k) => k.toLowerCase() === size.toLowerCase())) return void out.rejected.push({ what, why: `Size ${size} is not sold for this product.` });
      const single = parseLength(raw);
      const range = single ? null : readRange(raw);
      if (!single && !range) return void out.rejected.push({ what, why: 'Not a readable number.' });
      const unit = unitOf(label, (single ?? range)!.unit)!;

      if (kind === 'body') {
        const measure = bodyMeasure(label);
        const [min, max] = single ? [single.value, single.value] : [range!.min, range!.max];
        if (measure) out.bodyRanges.push({ size, measure, minCm: tidy(toCm(min, unit)), maxCm: tidy(toCm(max, unit)), original: `${raw} ${unit}` });
        return;
      }
      if (!single) return void out.rejected.push({ what, why: 'A range cannot be a garment measurement.' });
      if (!around) return void out.rejected.push({ what, why: 'This row is not a tee measurement.' });
      const { field, landmark } = around;
      const full = toCm(single.value, unit);
      const cm = tidy(loop ? full / 2 : full);
      const [low, high] = PLAUSIBLE[field] ?? [0.1, 200];
      if (cm < low || cm > high) return void out.rejected.push({ what, why: 'Not a plausible value for a tee.' });

      // "Length" and "Front length" in one table: keep the better described one.
      const key = `${size}/${field}`;
      const rank = trust.indexOf(landmark);
      const previous = best.get(key);
      if (previous !== undefined && previous < rank) return;
      if (previous !== undefined && previous > rank) out.measurements = out.measurements.filter((m) => m.size !== size || m.field !== field);
      best.set(key, rank);
      out.measurements.push({
        size, field, cm, originalValue: single.value, originalUnit: unit, landmark, reliability: options.reliability ?? 'manual',
        method: loop ? 'circumference_halved' : deduced ? 'unstated' : 'flat_retailer', excerpt: `${label.trim()}: ${raw.trim()}${single.unit ? '' : ` ${unit}`}`,
      });
    });
  }
  return out;
}
