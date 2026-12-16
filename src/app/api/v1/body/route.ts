import { route } from '@/app/api/handler';
import { createBody, listBodies } from '@/server/services/body';

export const GET = route('GET /body', async ({ db }) => ({ items: await listBodies(db) }));
export const POST = route('POST /body', ({ db, input }) => createBody(db, input));
