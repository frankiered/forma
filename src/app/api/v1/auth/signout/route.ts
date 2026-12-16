import { route } from '@/app/api/handler';
import { noCookies } from '@/server/auth/cookies';
import { Problem } from '@/server/services/problem';

export const POST = route('POST /auth/signout', async () => null, async (_, { deps, input, caller, setCookies }) => {
  setCookies(noCookies());
  await deps.auth.signOut(caller.token, input.everywhere).catch(() => {
    throw new Problem('unavailable', 'This device is signed out, but the sign-in service could not be told. Sign in and out again in a minute to be sure.');
  });
  return { ok: true as const };
});
