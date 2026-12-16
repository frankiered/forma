import { route } from '@/app/api/handler';

export const GET = route('GET /realtime', async ({ deps, caller }) => ({
  url: deps.env.SUPABASE_URL, key: deps.env.SUPABASE_PUBLISHABLE_KEY, token: caller.token, expiresAt: caller.claims.expiresAt, topic: `owner:${caller.claims.userId}`,
}));
