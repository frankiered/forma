import { open } from '@/app/api/handler';
import { limit, networkOf } from '@/server/auth/limits';
import { AuthRefusal, unavailable } from '@/server/auth/supabase';
import { whoIs } from '@/server/services/account';
import { signedOut } from '@/server/services/problem';

export const POST = open('POST /auth/refresh', async ({ deps, request, input }) => {
  await limit(deps.database, 'refresh-network', networkOf(request), 120, 3600);
  const session = await deps.sessions.renew(input.refreshToken).catch((error: unknown) => {
    throw error instanceof AuthRefusal && error.final ? signedOut() : unavailable('The sign-in service');
  });
  const claims = await deps.tokens.read(session.accessToken);
  if (!claims) throw unavailable('The sign-in service');
  return { ...session, me: await whoIs(deps.database, claims) };
});
