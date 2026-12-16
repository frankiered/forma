import { open } from '@/app/api/handler';
import { limit, networkOf } from '@/server/auth/limits';
import { AuthRefusal } from '@/server/auth/supabase';

/** Every address gets the same answer, at the same speed: the email is sent after answering, and a refusal is only written to the log. */
export const POST = open('POST /auth/code', async ({ deps, request, input, later }) => {
  await limit(deps.database, 'code-network', networkOf(request), 10, 3600);
  await limit(deps.database, 'code-email', input.email.toLowerCase(), 3, 600);
  later(async () => {
    await deps.auth.sendCode(input.email).catch((error: unknown) => console.warn(`A sign-in code was not sent: ${error instanceof AuthRefusal ? `${error.status} ${error.reason}` : 'unknown reason'}`));
  });
  return { ok: true as const };
});
