import type { CategoryId } from '@/domain/categories';
import { onLegs, readLabels, type Label } from './model.labels';
import { INSEAM_ROOM } from './model.assumed';
import type { FitSigns, FitWord, SizingChart } from './types';

/** A chart ready for use: centimeters, widths flat. `is` holds the middle and half of the range. Written to `charts.generated.ts`. */
export interface Chart {
  brands: string[]; stores?: string[]; garments: CategoryId[];
  /** Words for cuts, and names of models or kinds that have to be in the title. */
  cuts?: FitWord[]; names?: string[];
  of: 'body' | 'garment';
  /** How many pieces it is the middle of. Left out for a printed chart. */
  pieces?: number;
  from: string; on: string;
  sizes: [label: string, also: string[], is: Record<string, [middle: number, half: number]>][];
}

/** One spelling for a brand: `A.P.C.`, `APC` and `a.p.c` are the same, and so are `Rag & Bone` and `rag and bone`. */
export const brandKey = (name: string): string => name.normalize('NFKD').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '');
/** Every kind of hyphen and apostrophe, and every space, is the same here, so that a phrase is found as whole words. */
export const phraseKey = (text: string): string => ` ${text.normalize('NFKD').toLowerCase().replace(/\p{M}+/gu, '').replace(/['‘’ʼ´`′]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

const CUTS: Record<string, FitWord> = Object.fromEntries(Object.entries({
  skinny: 'skinny|super slim|extra slim|super skinny', slim: 'slim|fitted|tailored|trim|modern slim', regular: 'regular|classic|standard|traditional|normal',
  relaxed: 'relaxed|loose|easy|roomy|comfort', oversized: 'oversized|oversize|over sized|boxy|baggy',
}).flatMap(([cut, words]) => words.split('|').map((w) => [w, cut as FitWord])));
/** The cut that a phrase stands for, when it is nothing but that. `Slim` and `slim fit` are, `Slim Riviera Tee` is a model. */
export const cutIn = (phrase: string): FitWord | null => CUTS[phraseKey(phrase).trim().replace(/ (?:fit|fitting|cut)$/, '')] ?? null;

/** Words that only mean a cut when `fit` follows: a trim can be a ribbon, and easy can be the care. */
const NEEDS_FIT = /^(?:trim|easy|comfort|normal|standard|traditional|tailored)$/;
const IN_TITLE = Object.entries(CUTS).map(([word, cut]) => [NEEDS_FIT.test(word) ? ` ${word} fit ` : ` ${word} `, cut] as const);
const cutsTitled = (heading: string): FitWord[] => IN_TITLE.flatMap(([words, cut]) => (heading.includes(words) ? [cut] : []));
/** Names that many different pieces share. A chart of `blazer` or `tapered` is about a kind, one of `riviera polo shirt` about a model. */
const KIND = /^(?:(?:long|short) sleeved?s?|blazers?|suit jackets?|(?:over)?coats?|jackets?|(?:over|polo |dress |casual )?shirts?|shackets?|cardigans?|jumpers?|sweaters?|hood(?:y|ies?|ed)|sweats?|sweatshirts?|terry|t shirts?|tees?|polos?|crew ?necks?|v ?necks?|turtlenecks?|chinos?|joggers?|sweatpants|jeans?|trousers|pants|(?:swim )?shorts|tapered|straight|wide|wide leg|barrel|jogger|flared?|boot ?cut|cropped|drawstring|suits?|formal|tall|big|knit(?:wear)?)$/;

const INCH = 2.54;
/** A published chart in centimeters, with its widths flat. `around` says which fields go around. */
export function ready(c: SizingChart, around: (field: string) => boolean): Chart {
  const turn = (field: string, n: number) => (c.unit === 'in' ? n * INCH : n) / (c.of === 'garment' && c.widths === 'around' && around(field) ? 2 : 1);
  const tidy = (n: number) => Math.round(n * 100) / 100;
  const cuts = [...new Set((c.fit ?? []).flatMap((f) => cutIn(f) ?? []))];
  const names = [...new Set((c.fit ?? []).filter((f) => !cutIn(f)).map((f) => phraseKey(f).trim()))];
  return {
    brands: [...new Set(c.brand.map(brandKey))], ...(c.stores ? { stores: c.stores } : {}), garments: c.garments, ...(cuts.length ? { cuts } : {}), ...(names.length ? { names } : {}),
    of: c.of, ...(c.basis === 'sampled' ? { pieces: c.pieces ?? 1 } : {}), from: c.source.url, on: c.source.readAt,
    sizes: c.sizes.map((s) => {
      const is: Row = Object.fromEntries(Object.entries(s.is).map(([field, v]) => {
        const [low, high] = (Array.isArray(v) ? v : [v, v]).map((n) => turn(field, n)) as [number, number];
        return [field, [tidy((low + high) / 2), tidy((high - low) / 2)]];
      }));
      if (c.of === 'garment' && is.outseam && is.frontRise && !is.inseam) is.inseam = [tidy(is.outseam[0] - is.frontRise[0] + INSEAM_ROOM), is.outseam[1] + 2];
      return [s.size, s.also ?? [], is];
    }),
  };
}

type Row = Chart['sizes'][number][2];
/** A chart for one garment, with its labels read. */
export interface Open { id: number; chart: Chart; rows: { label: Label | null; is: Row }[]; find(size: string, label: Label | null): Row | null; /** How closely its words fit the piece: the length of a name in the title, or 1 or 2 for a cut. */ said: number }
function open(chart: Chart, id: number, category: CategoryId): Omit<Open, 'said'> {
  const byKey = new Map<string, Row>();
  const read = readLabels(category, chart.sizes.map(([size]) => size));
  const others = readLabels(category, chart.sizes.flatMap(([, also]) => also));
  const put = (key: string | undefined, row: Row) => { if (key && !byKey.has(key)) byKey.set(key, row); };
  for (const [size, , is] of chart.sizes) { put(`= ${size.toLowerCase()}`, is); put(read.get(size)?.key, is); }
  for (const [, also, is] of chart.sizes) for (const name of also) { put(`= ${name.toLowerCase()}`, is); put(others.get(name)?.key, is); }
  return {
    id, chart, rows: chart.sizes.map(([size, , is]) => ({ label: read.get(size) ?? null, is })),
    find: (size, label) => byKey.get(`= ${size.trim().toLowerCase()}`) ?? (label?.key ? byKey.get(label.key) ?? null : null),
  };
}

export interface Picked {
  /** Charts that are about this very model, then those of its cut, then those of the garment as a whole. Best first. */
  model: Open[]; cut: Open[]; any: Open[];
  /** Charts of other cuts of the same garment. Better than nothing, once the usual difference between the cuts is taken off. */
  other: Open[];
  body: Open[];
  /** The same for pieces that got the same charts. */
  key: string;
}
const NOTHING: Picked = { model: [], cut: [], any: [], other: [], body: [], key: '' };
const SLEEVES = /^(long|short) sleeved?s?$/;
const NAMED = 10;

/** All charts, found by brand first. Each brand's charts are opened once for each garment. */
export function chartBook(charts: readonly Chart[]) {
  const byBrand = new Map<string, Chart[]>();
  for (const c of charts) for (const b of c.brands) byBrand.set(b, [...(byBrand.get(b) ?? []), c]);
  const opened = new Map<string, Omit<Open, 'said'>[]>();
  const of = (key: string, store: string, category: CategoryId) => {
    const at = `${key}|${store}|${category}`;
    let list = opened.get(at);
    if (!list) opened.set(at, (list = (byBrand.get(key) ?? []).filter((c) => c.garments.includes(category) && (!c.stores || c.stores.includes(store) || c.of === 'body')).map((c) => open(c, charts.indexOf(c), category))));
    return list;
  };
  return {
    has: (brand: string) => byBrand.has(brandKey(brand)),
    pick(brand: string, store: string, category: CategoryId, title: string, signs: FitSigns, sleeves: string, sizes: string[], labels: Map<string, Label | null>): Picked {
      const mine = of(brandKey(brand), store, category);
      if (!mine.length) return NOTHING;
      let heading = '';
      // What another store shows as the brand's size chart is the brand's all the same. It counts where there is no better one.
      const copied: Open[] = [];
      let titled: FitWord[] | null = null;
      const out: Omit<Picked, 'key'> = { model: [], cut: [], any: [], other: [], body: [] };
      for (const o of mine) {
        const { names = [], cuts = [] } = o.chart;
        if (!heading && (names.length || cuts.length)) heading = phraseKey(title);
        // A shop rarely writes which sleeves a tee has, so for those the kind of garment counts too.
        const found = !names.length ? undefined : names.filter((n) => heading.includes(` ${n} `) || SLEEVES.exec(n)?.[1] === sleeves).sort((a, b) => b.length - a.length)[0];
        // The text is not searched for a cut. It can be about the trousers worn with a shirt.
        const cut = !cuts.length ? 0 : cuts.includes(signs.fit!) ? 2 : cuts.some((c) => (titled ??= cutsTitled(heading)).includes(c)) ? 1 : 0;
        const entry: Open = { ...o, said: found ? NAMED + found.length : cut };
        const plain = !names.length && !cuts.length;
        if (o.chart.of === 'body') { if (entry.said || plain) (!o.chart.stores || o.chart.stores.includes(store) ? out.body : copied).push(entry); }
        else if (found && !KIND.test(found)) out.model.push(entry);
        else if (entry.said) out.cut.push(entry);
        else if (plain) out.any.push(entry);
        else if (cuts.length) out.other.push(entry);
      }
      if (!out.body.length) out.body = copied;
      const knows = (o: Open) => sizes.filter((s) => o.find(s, labels.get(s) ?? null)).length;
      const order = (a: Open, b: Open) => b.said - a.said || Number(!!b.chart.stores) - Number(!!a.chart.stores) || knows(b) - knows(a) || Number(!!a.chart.pieces) - Number(!!b.chart.pieces);
      for (const list of Object.values(out)) if (list.length > 1) list.sort(order);
      return { ...out, key: Object.values(out).map((list) => list.map((o) => o.id).join()).join('/') };
    },
  };
}
/** The chest, or for trousers the waist, that a row of a body chart is cut for. */
export const bodyIn = (category: CategoryId, row: Row): number | null => (onLegs(category) ? (row.trouserWaist ?? row.waist)?.[0] : row.chest?.[0]) ?? null;
