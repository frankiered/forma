import { z } from 'zod';
import { Problem } from '../services/problem';

/** Plain requests to Supabase. Its own client library is not used here, because it wants a WebSocket that a server does not need. */
export interface SupabaseConfig { url: string; publishableKey: string; secretKey: string; request: typeof fetch }

const session = z.object({ access_token: z.string(), refresh_token: z.string(), expires_in: z.number(), expires_at: z.number().optional() });
export interface Session { accessToken: string; refreshToken: string; expiresAt: number }
const failure = z.object({ error_code: z.string().optional(), code: z.union([z.string(), z.number()]).optional() });

/** What Auth answered when it was not a yes. Never holds the address or the code that was sent. */
export class AuthRefusal extends Error {
  constructor(readonly status: number, readonly reason: string) {
    super(`Sign-in service answered ${status} ${reason}`);
    this.name = 'AuthRefusal';
  }
  /** True when the session itself is over. Anything else may just be a bad moment. */
  get final(): boolean {
    return this.status < 500 && this.status !== 429;
  }
}
/** The older kind of key is a token and has to be sent twice. */
export const keyHeaders = (key: string): Record<string, string> => ({ apikey: key, ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) });

export function createAuth({ url, publishableKey, secretKey, request }: SupabaseConfig) {
  async function ask(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
    let r: Response;
    try {
      r = await request(`${url}/auth/v1${path}`, { ...init, cache: 'no-store', signal: AbortSignal.timeout(8_000), headers: { ...keyHeaders(publishableKey), 'content-type': 'application/json', ...init.headers } });
    } catch {
      throw new AuthRefusal(503, 'unreachable');
    }
    if (r.ok) return r;
    const body = failure.safeParse(await r.json().catch(() => null)).data;
    throw new AuthRefusal(r.status, String(body?.error_code ?? body?.code ?? ''));
  }
  const post = (path: string, body: object, headers?: Record<string, string>) => ask(path, { method: 'POST', body: JSON.stringify(body), headers });
  const toSession = async (r: Response): Promise<Session> => {
    const s = session.parse(await r.json());
    return { accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? Math.floor(Date.now() / 1000) + s.expires_in };
  };
  return {
    /** Only people who were invited get an email. Nobody can sign up here. */
    sendCode: async (email: string): Promise<void> => void (await post('/otp', { email, create_user: false })),
    verifyCode: async (email: string, code: string): Promise<Session> => toSession(await post('/verify', { type: 'email', email, token: code })),
    refresh: async (refreshToken: string): Promise<Session> => toSession(await post('/token?grant_type=refresh_token', { refresh_token: refreshToken })),
    /** Ends this session, or every session of this person. An ended session is as good as ending it. */
    async signOut(accessToken: string, everywhere: boolean): Promise<void> {
      try {
        await post(`/logout?scope=${everywhere ? 'global' : 'local'}`, {}, { authorization: `Bearer ${accessToken}` });
      } catch (error) {
        if (!(error instanceof AuthRefusal) || ![401, 403, 404].includes(error.status)) throw error;
      }
    },
    keys: async (): Promise<unknown> => (await ask('/.well-known/jwks.json')).json(),
    /** The only use of the secret key. The person's rows go with the account. */
    async deleteUser(userId: string): Promise<void> {
      try {
        await ask(`/admin/users/${userId}`, { method: 'DELETE', headers: keyHeaders(secretKey) });
      } catch (error) {
        if (!(error instanceof AuthRefusal) || error.status !== 404) throw error;
      }
    },
  };
}
export type Auth = ReturnType<typeof createAuth>;
export const unavailable = (what = 'Forma'): Problem => new Problem('unavailable', `${what} cannot be reached right now. Try again in a minute.`, { retryAfter: 60 });
