import { open } from '@/app/api/handler';
import { sessionCookies } from '@/server/auth/cookies';
import { limit, networkOf } from '@/server/auth/limits';
import { AuthRefusal, unavailable } from '@/server/auth/supabase';
import { whoIs } from '@/server/services/account';
import { Problem } from '@/server/services/problem';

export const POST = open('POST /auth/verify', async ({ deps, request, input, setCookies }) => {
  // Cookies are only for a page of this website, and a browser always says where a page came from.
  if (input.client === 'web' && !request.headers.has('origin')) throw new Problem('forbidden', 'That request did not come from this website.');
  await limit(deps.database, 'verify-network', networkOf(request), 30, 3600);
  await limit(deps.database, 'verify-email', input.email.toLowerCase(), 10, 600);
  const session = await deps.auth.verifyCode(input.email, input.code).catch((error: unknown) => {
    if (error instanceof AuthRefusal && error.final) throw new Problem('invalid', 'That code is not right, or it has run out. Ask for a new one.');
    throw unavailable('The sign-in service');
  });
  const claims = await deps.tokens.read(session.accessToken);
  if (!claims) throw unavailable('The sign-in service');
  const me = await whoIs(deps.database, claims);
  if (input.client === 'native') return { me, tokens: { ...session, me } };
  setCookies(sessionCookies(session));
  return { me, tokens: null };
});
