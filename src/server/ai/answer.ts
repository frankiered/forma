import type { z } from 'zod';
import { aiAnswer, type handoffPreview } from '@/contract/v1';
import { productAddress, samePage, sourceAddress } from './address';
import { findEnvelope, type Envelope } from './envelope';
import { checkFact, type Fact } from './facts';
import type { HandoffProduct } from './handoff';
import { cleanText, letters } from './text';

export interface AnswerProduct extends HandoffProduct { id: string; measurements?: { size: string; field: string; cm: number }[] }
/** One thing from a chat that passed every check. A measurement has a size and centimeters. Everything else is evidence in words. */
export interface AcceptableClaim { key: string; productId: string; field: string; size: string | null; value: string; cm: number | null; originalValue: number | null; originalUnit: 'cm' | 'in' | null; sourceUrl: string; quote: string }
/** How an accepted measurement is stored. It stays out of every score until the owner confirms the number. */
export const AI_MEASUREMENT = { origin: 'ai', landmark: 'unknown', method: 'unstated', reliability: 'manual', inUse: false } as const;

type Preview = Omit<z.infer<typeof handoffPreview>, 'handoffId'>;
type Item = Preview['items'][number];
interface Draft { item: Item; fact: Fact | null }
const MAX_CLAIMS = 200;
const MAX_SUGGESTIONS = 20;
const MAX_NOTE = 4000;

const claimShape = aiAnswer.shape.claims.unwrap().element;
const suggestionShape = aiAnswer.shape.suggestions.unwrap().element;
const listOf = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const refusal = (key: string, label: string, why: string): Item => ({ key, productId: null, label, value: '', sourceUrl: '', quote: '', status: 'rejected', why });

function productFor(named: string, products: AnswerProduct[]): AnswerProduct | undefined {
  const place = /^product-(\d{1,2})$/.exec(named);
  if (place) return products[Number(place[1]) - 1];
  const address = productAddress(named);
  if (!address) return undefined;
  const known = products.flatMap((p) => { const own = productAddress(p.url); return own ? [{ p, own }] : []; });
  const exact = known.find((k) => samePage(k.own, address));
  if (exact) return exact.p;
  const similar = known.filter((k) => samePage(k.own, address, { query: false }));
  return similar.length === 1 ? similar[0]!.p : undefined;
}

function readClaim(raw: unknown, key: string, products: AnswerProduct[]): Draft {
  const given = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const shaped = claimShape.safeParse({ ...given, size: typeof given.size === 'number' ? String(given.size) : given.size, quote: typeof given.quote === 'string' ? given.quote.slice(0, 400) : given.quote });
  if (!shaped.success) return { item: refusal(key, cleanText(given.field, 40) || 'Fact', 'This entry is not in the expected form.'), fact: null };
  const c = shaped.data;
  const claim = { ...c, field: cleanText(c.field, 40), size: cleanText(c.size, 20) || null, value: typeof c.value === 'number' ? c.value : cleanText(c.value, 300), quote: cleanText(c.quote, 400) };
  const source = sourceAddress(c.sourceUrl);
  const item = { key, productId: null, label: claim.field || 'Fact', value: String(claim.value).slice(0, 120), sourceUrl: source ?? '', quote: claim.quote };

  const product = productFor(c.productUrl, products);
  if (!product) return { item: { ...item, status: 'rejected', why: 'This is about a product that was not in the request.' }, fact: null };
  const result = checkFact(claim, product);
  if (!('fact' in result)) return { item: { ...item, productId: product.id, label: result.label, value: result.value, status: 'rejected', why: result.why }, fact: null };
  const { fact } = result;
  const doubt = source ? fact.doubt : 'There is no public page behind this, so it could not be checked.';
  const from = source ? new URL(source).hostname.replace(/^www\./, '') : '';
  const why = doubt ?? (fact.cm === null ? `From ${from}. It is kept as a note with its source.` : `From ${from}. It does not change a score until you confirm the number yourself.`);
  return { item: { ...item, productId: product.id, label: fact.label, value: fact.value, status: doubt ? 'unverified' : 'can_add', why }, fact };
}

/** The same thing said twice counts once. Two different values are both shown, and neither can be added. */
function settle(drafts: Draft[]): void {
  const groups = new Map<string, Draft[]>();
  for (const d of drafts) {
    if (!d.fact || d.item.status !== 'can_add') continue;
    // Two shops may ask two prices. One shop may not.
    const shop = ['price', 'availability'].includes(d.fact.field) ? new URL(d.item.sourceUrl).hostname : '';
    const key = [d.item.productId, d.fact.field, d.fact.size, shop].join('|');
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const same = (a: Fact, b: Fact) => (a.cm !== null && b.cm !== null ? Math.abs(a.cm - b.cm) <= 0.5 : letters(a.value) === letters(b.value));
  for (const [first, ...rest] of groups.values()) {
    const all = [first!, ...rest];
    if (rest.every((d) => same(first!.fact!, d.fact!))) for (const d of rest) Object.assign(d.item, { status: 'rejected', why: 'The answer already said this above.' });
    else for (const d of all) Object.assign(d.item, { status: 'unverified', why: `The answer gives different values: ${[...new Set(all.map((x) => x.fact!.value))].join(' and ')}. Check the product page.` });
  }
}

function readSuggestions(raw: unknown, products: AnswerProduct[]): Preview['suggestions'] {
  const own = products.flatMap((p) => productAddress(p.url) ?? []);
  const out: Preview['suggestions'] = [];
  for (const entry of listOf(raw).slice(0, 100)) {
    const s = suggestionShape.safeParse(entry);
    const url = s.success && sourceAddress(s.data.url) ? productAddress(s.data.url) : null;
    if (!s.success || !url || out.length >= MAX_SUGGESTIONS || [...own, ...out.map((o) => o.url)].some((o) => samePage(o, url))) continue;
    out.push({ url, title: cleanText(s.data.title, 200) || new URL(url).hostname, why: cleanText(s.data.why, 400) });
  }
  return out;
}

function readBody(body: Envelope, products: AnswerProduct[]): { preview: Preview; claims: AcceptableClaim[] } {
  const raw = listOf(body.claims);
  const drafts = raw.slice(0, MAX_CLAIMS).map((c, i) => readClaim(c, `claim-${i + 1}`, products));
  settle(drafts);
  const items = drafts.map((d) => d.item);
  if (raw.length > MAX_CLAIMS) items.push(refusal('claims-over', 'More facts', `Only the first ${MAX_CLAIMS} facts were read.`));
  const claims = drafts.flatMap(({ item, fact }) => (fact && item.status === 'can_add' ? [{
    key: item.key, productId: item.productId!, field: fact.field, size: fact.size, value: fact.value, cm: fact.cm, originalValue: fact.originalValue, originalUnit: fact.originalUnit, sourceUrl: item.sourceUrl, quote: item.quote,
  }] : []));
  return { preview: { kind: 'json', items, suggestions: readSuggestions(body.suggestions, products), note: cleanText(body.summary, MAX_NOTE, { lines: true }) }, claims };
}

const NOT_READ = {
  too_long: 'The answer is too long to read. Ask the chat for a shorter one.',
  too_deep: 'The answer is nested too deep to read. Ask the chat to send only the JSON form.',
  damaged: 'The JSON looks cut off or damaged, so only the text was kept. Ask the chat to send it again.',
  failed: 'The answer could not be read.',
};
const unread = (why: keyof typeof NOT_READ, note = ''): { preview: Preview; claims: AcceptableClaim[] } => ({ preview: { kind: 'text', items: [refusal('answer', 'Answer', NOT_READ[why])], suggestions: [], note }, claims: [] });

/**
 * Reads what was pasted from a chat and says what could be added, and why not for the rest. It saves nothing and never throws.
 * `claims` holds only what passed every check. Plain text becomes a note.
 */
export function readAnswer(text: string, products: AnswerProduct[]): { preview: Preview; claims: AcceptableClaim[] } {
  try {
    const answer = typeof text === 'string' ? text : '';
    const found = findEnvelope(answer);
    if (found.kind === 'answer') return readBody(found.body, Array.isArray(products) ? products : []);
    if (found.kind === 'too_long' || found.kind === 'too_deep') return unread(found.kind);
    const note = cleanText(answer, MAX_NOTE, { lines: true });
    return found.kind === 'damaged' ? unread('damaged', note) : { preview: { kind: 'text', items: [], suggestions: [], note }, claims: [] };
  } catch {
    return unread('failed');
  }
}

/** The picked facts, read again from the stored text. Anything that did not pass is ignored, whatever the keys say. */
export const acceptClaims = (text: string, products: AnswerProduct[], keys: string[]): AcceptableClaim[] => readAnswer(text, products).claims.filter((c) => keys.includes(c.key));
