const KEY = 'forma-pending-link';
const A_DAY = 86_400_000;

/** A link that was shared before signing in. It waits here until someone decides about it. */
export function holdLink(url: string) {
  localStorage.setItem(KEY, JSON.stringify({ url, at: Date.now() }));
}
export function heldLink(): string | null {
  try {
    const held = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { url: string; at: number } | null;
    return held && Date.now() - held.at < A_DAY ? held.url : null;
  } catch {
    return null;
  }
}
export const dropLink = () => localStorage.removeItem(KEY);
