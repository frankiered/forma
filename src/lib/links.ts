const CANDIDATE = /(?:https?:\/\/|www\.)[^\s<>"']+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"']+/i;

/** The first web address inside pasted or shared text. Null when the text is a plain request. */
export function firstLink(text: string): string | null {
  const found = CANDIDATE.exec(text)?.[0].replace(/[.,;:!?)\]]+$/, '');
  if (!found) return null;
  try {
    return new URL(/^https?:/i.test(found) ? found : `https://${found}`).href;
  } catch {
    return null;
  }
}

/** Where to go after signing in. Only pages inside Forma count, so a crafted link cannot send anyone elsewhere. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !/^\/(?![/\\])/.test(next) || next.startsWith('/sign-in')) return '/';
  return next;
}

/** The sign-in page, remembering the page that asked for it. */
export const signInFor = (path: string): string => (safeNext(path) === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(path)}`);

/** Apps put a shared link in any of these three places. */
export const sharedLink = (q: URLSearchParams): string | null => ['url', 'text', 'title'].map((k) => firstLink(q.get(k) ?? '')).find(Boolean) ?? null;

/** The page to open once signed in. What the shop bookmark wrote after the # is kept, and so is a link that was shared earlier. */
export function afterSignIn(search: string, hash: string, held: string | null): string {
  if (hash.startsWith('#from=')) return `/import${hash}`;
  const next = safeNext(new URLSearchParams(search).get('next'));
  return next === '/' && held ? '/share' : next;
}
