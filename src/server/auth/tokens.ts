import { createHmac, createPublicKey, timingSafeEqual, verify, type JsonWebKey, type KeyObject } from 'node:crypto';
import { z } from 'zod';
import type { Claims } from '../db/db';

const header = z.object({ alg: z.enum(['ES256', 'HS256']), kid: z.string().optional() });
const payload = z.object({
  iss: z.string(), aud: z.union([z.string(), z.array(z.string())]), sub: z.uuid(), session_id: z.uuid(), exp: z.number(), nbf: z.number().optional(), iat: z.number().optional(),
  role: z.literal('authenticated'), is_anonymous: z.literal(false).optional(), email: z.string().default(''), app_metadata: z.object({ role: z.string().optional() }).loose().default({}),
});
const jwks = z.object({ keys: z.array(z.object({ kid: z.string(), kty: z.string(), alg: z.string().optional(), crv: z.string().optional() }).loose()) });
const LEEWAY_SECONDS = 5;
const KEEP_KEYS_MS = 10 * 60_000;
const ASK_AGAIN_MS = 30_000;

export interface TokenReader { read(token: string): Promise<Claims | null> }
export interface TokenOptions {
  issuer: string; loadKeys: () => Promise<unknown>; now?: () => number;
  /** Only for a project that still signs with a shared secret. Without it, HS256 is refused. */
  sharedSecret?: string;
}

/**
 * Checks a Supabase access token by its signature, issuer, audience and time. Null means not signed in.
 * Whether the session still exists is asked of the database, at the start of every transaction.
 */
export function createTokenReader({ issuer, loadKeys, now = Date.now, sharedSecret }: TokenOptions): TokenReader {
  let keys = new Map<string, KeyObject>();
  let loadedAt = -Infinity;
  let loading: Promise<void> | undefined;
  const load = () => (loading ??= (async () => {
    const found = jwks.parse(await loadKeys()).keys.filter((k) => k.kty === 'EC' && k.crv === 'P-256' && (k.alg ?? 'ES256') === 'ES256');
    keys = new Map(found.map((k) => [k.kid, createPublicKey({ key: k as JsonWebKey, format: 'jwk' })]));
    loadedAt = now();
  })().finally(() => { loading = undefined; }));
  /** Signing keys change now and then. An unknown one is looked up again, but not for every made-up token. */
  async function keyFor(kid: string): Promise<KeyObject | undefined> {
    const age = now() - loadedAt;
    // With keys in hand, a failed look-up is not a reason to sign anyone out.
    if (age > KEEP_KEYS_MS || (!keys.has(kid) && age > ASK_AGAIN_MS)) await load().catch((error: unknown) => { if (!keys.size) throw error; });
    return keys.get(kid);
  }

  return {
    async read(token) {
      const parts = token.split('.');
      if (parts.length !== 3 || token.length > 8000) return null;
      const [h, p, s] = parts as [string, string, string];
      const json = (part: string): unknown => {
        try {
          return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
        } catch {
          return null;
        }
      };
      const head = header.safeParse(json(h));
      const body = payload.safeParse(json(p));
      if (!head.success || !body.success) return null;
      const signature = Buffer.from(s, 'base64url');
      const signed = Buffer.from(`${h}.${p}`);
      if (head.data.alg === 'HS256') {
        if (!sharedSecret) return null;
        const expected = createHmac('sha256', sharedSecret).update(signed).digest();
        if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
      } else {
        const key = head.data.kid ? await keyFor(head.data.kid) : undefined;
        if (!key || !verify('sha256', signed, { key, dsaEncoding: 'ieee-p1363' }, signature)) return null;
      }
      const c = body.data;
      const at = now() / 1000;
      if (c.iss !== issuer || ![c.aud].flat().includes('authenticated') || c.exp <= at - LEEWAY_SECONDS || (c.nbf ?? 0) > at + LEEWAY_SECONDS) return null;
      return { userId: c.sub, sessionId: c.session_id, email: c.email, role: c.app_metadata.role === 'owner' ? 'owner' : 'member', expiresAt: c.exp };
    },
  };
}
