import { createHash } from 'node:crypto';
import type { Claims } from '../db/db';
import { Problem, signedOut } from '../services/problem';
import { ACCESS_COOKIE, REFRESH_COOKIE, readCookie, sessionCookies } from './cookies';
import { AuthRefusal, unavailable, type Auth, type Session } from './supabase';
import type { TokenReader } from './tokens';

export interface Caller {
  claims: Claims; token: string;
  /** `cookie` is the website. Only those requests can be sent by somebody else's page, so only they need an origin check. */
  by: 'cookie' | 'bearer';
  /** Set when the session was renewed on the way. */
  cookies: string[];
}
/** Renewed a little early, so a token never ends in the middle of a request or of a live connection. */
const EARLY_SECONDS = 5 * 60;
const REMEMBER_MS = 30_000;

/** Thrown when the session is over for good, so the cookies can go too. */
export class SessionOver extends Problem {
  constructor() {
    super('signed_out', signedOut().message);
  }
}

export function createSessions(auth: Auth, tokens: TokenReader) {
  const renewing = new Map<string, Promise<Session>>();
  /**
   * A page that opens sends several requests at once, all with the same old token. They share one renewal.
   * Two copies of the server may still renew at the same time, and Supabase then gives both the same new session.
   */
  function renew(refreshToken: string): Promise<Session> {
    const key = createHash('sha256').update(refreshToken).digest('hex');
    const known = renewing.get(key);
    if (known) return known;
    const fresh = auth.refresh(refreshToken);
    renewing.set(key, fresh);
    const forget = () => void renewing.delete(key);
    fresh.then(() => setTimeout(forget, REMEMBER_MS).unref(), forget);
    return fresh;
  }

  return {
    renew,
    async caller(headers: Headers): Promise<Caller> {
      const bearer = /^Bearer\s+(\S+)$/i.exec(headers.get('authorization') ?? '')?.[1];
      if (bearer) {
        const claims = await tokens.read(bearer).catch(() => { throw unavailable('The sign-in service'); });
        if (!claims) throw signedOut();
        return { claims, token: bearer, by: 'bearer', cookies: [] };
      }
      const cookie = headers.get('cookie');
      const [access, refresh] = [readCookie(cookie, ACCESS_COOKIE), readCookie(cookie, REFRESH_COOKIE)];
      const claims = access ? await tokens.read(access).catch(() => { throw unavailable('The sign-in service'); }) : null;
      if (claims && (claims.expiresAt - Date.now() / 1000 > EARLY_SECONDS || !refresh)) return { claims, token: access!, by: 'cookie', cookies: [] };
      if (!refresh) throw signedOut();
      try {
        const next = await renew(refresh);
        const renewed = await tokens.read(next.accessToken);
        if (!renewed) throw new AuthRefusal(503, 'bad token');
        return { claims: renewed, token: next.accessToken, by: 'cookie', cookies: sessionCookies(next) };
      } catch (error) {
        if (error instanceof AuthRefusal && error.final) throw new SessionOver();
        // Still good for a few minutes, so a bad moment of the sign-in service is not noticed.
        if (claims) return { claims, token: access!, by: 'cookie', cookies: [] };
        throw unavailable('The sign-in service');
      }
    },
  };
}
export type Sessions = ReturnType<typeof createSessions>;
