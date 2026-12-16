import { route } from '@/app/api/handler';
import { noCookies } from '@/server/auth/cookies';
import { removeRows } from '@/server/services/account';
import { Problem } from '@/server/services/problem';

export const maxDuration = 60;

/**
 * Photos first: they do not go away with the account, and only their owner may remove them. If any step fails, the session is still good
 * and the same request can be sent again.
 */
export const DELETE = route('DELETE /account', async ({ db, photos }) => {
  await photos.empty();
  await removeRows(db);
}, async (_, { deps, caller, photos, setCookies }) => {
  try {
    // Once more, for a picture that another device was sending at that moment.
    await photos.empty();
    await deps.auth.deleteUser(caller.claims.userId);
  } catch {
    throw new Problem('unavailable', 'Your photos and records are gone, but the account itself could not be removed yet. Try again in a minute.', { retryAfter: 60 });
  }
  setCookies(noCookies());
  return { ok: true as const };
});
