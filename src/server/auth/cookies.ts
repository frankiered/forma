/** Names only, so the middleware can import this file without anything else. `__Host-` ties a cookie to this host, over HTTPS. */
export const ACCESS_COOKIE = '__Host-access';
export const REFRESH_COOKIE = '__Host-refresh';
const SIXTY_DAYS = 60 * 24 * 60 * 60;
const RULES = 'Path=/; HttpOnly; Secure; SameSite=Lax';

const set = (name: string, value: string, seconds: number) => `${name}=${value}; Max-Age=${seconds}; ${RULES}`;
export const sessionCookies = (s: { accessToken: string; refreshToken: string; expiresAt: number }): string[] => [
  set(ACCESS_COOKIE, s.accessToken, Math.max(1, Math.floor(s.expiresAt - Date.now() / 1000))), set(REFRESH_COOKIE, s.refreshToken, SIXTY_DAYS),
];
export const noCookies = (): string[] => [set(ACCESS_COOKIE, '', 0), set(REFRESH_COOKIE, '', 0)];

export function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim() || null;
  }
  return null;
}
