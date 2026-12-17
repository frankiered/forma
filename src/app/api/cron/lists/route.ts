import { createHash, timingSafeEqual } from 'node:crypto';
import { CATEGORY_IDS } from '@/domain/categories';
import { deps } from '@/server/services/deps';

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Vercel calls this once a day and sends the secret itself. The page reader then reads the stores' lists that are getting old, so that searches stay quick. */
export async function GET(request: Request): Promise<Response> {
  const { env, refreshLists } = deps();
  const given = request.headers.get('authorization') ?? '';
  if (!env.CRON_SECRET || !timingSafeEqual(digest(given), digest(`Bearer ${env.CRON_SECRET}`))) return Response.json({ error: 'Not allowed.' }, { status: 401 });
  const started = await refreshLists(CATEGORY_IDS);
  return Response.json({ started }, { status: started ? 200 : 502, headers: { 'cache-control': 'no-store' } });
}
