import type { CategoryId } from '@/domain/categories';
import { NOT_A_GARMENT, categoryFrom } from '@/server/import/facts';
import type { SectionSeen, WindowLists } from './contract';

/** What the page itself loaded as its list. Other money than dollars means that another country's shop was open, and its prices must not pass for these. */
export function answersOf<T>(lists: Pick<WindowLists, 'holds' | 'inPage'>, seen: SectionSeen): T[] {
  const money = [...seen.html.matchAll(/"currency(?:Code)?":"([A-Z]{3})"/g)].map((m) => m[1]);
  if (!money.length || money.some((m) => m !== 'USD')) throw new Error('The page did not show its prices in dollars.');
  const found = seen.answers.filter((a) => lists.holds(new URL(a.url))).flatMap((a): T[] => {
    try { return [JSON.parse(a.text) as T]; } catch { return []; }
  });
  const written = lists.inPage?.(seen.html);
  if (written) found.push(written as T);
  if (!found.length) throw new Error('The page did not load its list.');
  return found;
}

/** The garment that the name says it is, then the store's own word for it, then the section it hangs in. */
export function garmentOf(title: string, group: string, section: CategoryId): CategoryId | null {
  const named = categoryFrom(title);
  return named ?? (NOT_A_GARMENT.test(title) ? null : categoryFrom(group) ?? section);
}
