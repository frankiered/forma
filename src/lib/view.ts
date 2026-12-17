import { ENDPOINTS, type Input, type SearchState } from '@/contract/v1';
import { money } from '@/domain/words';

/** The wanted order and choices. Only what differs from the usual is in it, so the usual view has one address and one place in memory. */
export type View = Input<'GET /search/:id'>;
export type Lists = 'stores' | 'brands' | 'colours' | 'sizes';
const shape = ENDPOINTS['GET /search/:id'].input.shape;
const KEYS = Object.keys(shape) as (keyof View)[];

/** An address can be typed, shortened or old, so what makes no sense in it is passed over. */
export function viewIn(params: { get(key: string): string | null }): View {
  return Object.fromEntries(KEYS.flatMap((key) => {
    const given = params.get(key);
    const read = given ? shape[key].safeParse(given) : null;
    return read?.success && String(read.data) !== String(shape[key].parse(undefined)) ? [[key, given]] : [];
  }));
}
export function inAddress(view: View): string {
  const text = new URLSearchParams(KEYS.flatMap((key) => (view[key] ? [[key, String(view[key])]] : []))).toString();
  return text && `?${text}`;
}

/** A limit is typed without cents, so it is shown without them. */
const whole = (amount: string, currency: string) => money(Number(amount), currency).replace(/[.,]00(?=\D*$)/, '');
const parts = (text = '') => text.split('|').filter(Boolean);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const has = (text: string | undefined, value: string): boolean => parts(text).some((x) => same(x, value));
export const flip = (text: string | undefined, value: string): string => (has(text, value) ? parts(text).filter((x) => !same(x, value)) : [...parts(text), value]).join('|');

export interface Choice { label: string; without: View }
/** What is chosen, in words, each with the view that is left without it. Another choice starts at the top again, so the longer page is dropped. */
export function picks(view: View, facets: SearchState['facets'], currency: string): Choice[] {
  const drop = (label: string, change: View): Choice => ({ label, without: { ...view, limit: undefined, ...change } });
  const list = (key: Lists, name = (label: string) => label) => parts(view[key]).map((v) => drop(name(facets[key].find((f) => same(f.value, v))?.label ?? v), { [key]: flip(view[key], v) || undefined }));
  return [
    ...(view.condition && view.condition !== 'any' ? [drop(view.condition === 'used' ? 'Used' : 'New', { condition: undefined })] : []),
    ...(view.likely === 'true' ? [drop('Likely fits me', { likely: undefined })] : []),
    ...(view.mySize === 'true' ? [drop('In stock in my size', { mySize: undefined })] : []), ...(view.inStock === 'true' ? [drop('In stock', { inStock: undefined })] : []),
    ...(view.min ? [drop(`From ${whole(view.min, currency)}`, { min: undefined })] : []), ...(view.max ? [drop(`Up to ${whole(view.max, currency)}`, { max: undefined })] : []),
    ...list('sizes', (l) => `Size ${l}`), ...list('colours'), ...list('brands'), ...list('stores'),
  ];
}
