import type { CategoryId } from '@/domain/categories';
import { createSessions, type Sessions } from '../auth/session';
import { createAuth, type Auth } from '../auth/supabase';
import { createTokenReader, type TokenReader } from '../auth/tokens';
import type { Claims, Database } from '../db/db';
import { openPool } from '../db/pool';
import { env, type Env } from '../env';
import { supabasePhotos, type StoredPhotos } from './storage';

/** Everything the API needs from the outside. Tests replace the database and `request`, and keep the rest as it is. */
export interface Deps {
  env: Env; database: Database; auth: Auth; tokens: TokenReader; sessions: Sessions;
  photos(claims: Claims, token: string): StoredPhotos;
  /** Tells the edge function which jobs to take. It answers before it starts, and a lost message is sent again by a later request. */
  askReader(jobIds: string[]): Promise<void>;
  /** Starts the daily round over the stores' lists. False when the page reader did not take it. */
  refreshLists(garments: readonly CategoryId[]): Promise<boolean>;
  /** Compares every answer with the contract. On in tests. */
  checkAnswers: boolean;
}

export function createDeps(settings: Env, database: Database, request: typeof fetch = (...a) => fetch(...a), checkAnswers = false): Deps {
  const supabase = { url: settings.SUPABASE_URL, publishableKey: settings.SUPABASE_PUBLISHABLE_KEY, secretKey: settings.SUPABASE_SECRET_KEY, request };
  const auth = createAuth(supabase);
  const tokens = createTokenReader({ issuer: `${settings.SUPABASE_URL}/auth/v1`, loadKeys: auth.keys, sharedSecret: settings.SUPABASE_JWT_SECRET });
  const tellReader = (body: object) => request(`${settings.SUPABASE_URL}/functions/v1/retrieve`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forma-secret': settings.FORMA_RETRIEVE_SECRET }, body: JSON.stringify(body), signal: AbortSignal.timeout(8_000),
  });
  return {
    env: settings, database, auth, tokens, sessions: createSessions(auth, tokens), checkAnswers,
    photos: (claims, token) => supabasePhotos({ ...supabase, token, ownerId: claims.userId }),
    async askReader(jobIds) {
      await Promise.all(jobIds.map((jobId) => tellReader({ jobId }).then((r) => {
        if (!r.ok) console.warn(`The page reader answered ${r.status}.`);
      }, () => console.warn('The page reader could not be reached.'))));
    },
    refreshLists: (garments) => tellReader({ refresh: garments }).then((r) => r.ok, () => false),
  };
}

// Kept on the global object, because a development server loads this file again after every change.
const holder = globalThis as { formaDeps?: Deps };
export const deps = (): Deps => (holder.formaDeps ??= createDeps(env(), openPool(env().DATABASE_URL, env().DATABASE_CA)));
/** For tests. */
export const replaceDeps = (d: Deps | undefined): void => { holder.formaDeps = d; };
