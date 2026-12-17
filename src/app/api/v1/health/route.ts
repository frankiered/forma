import { open } from '@/app/api/handler';

export const GET = open('GET /health', async ({ deps }) => {
  const database = await deps.database.transaction((db) => db.query('select 1')).then(() => true, () => false);
  return { ok: database, version: (process.env.FORMA_VERSION || process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7), database };
});
