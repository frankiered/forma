import { route } from '@/app/api/handler';
import { garmentView, garmentViews } from '@/server/services/garment-views';
import { createGarment, listGarments } from '@/server/services/garments';

export const GET = route('GET /garments', ({ db }) => listGarments(db), async (items, { photos }) => ({ items: await garmentViews(photos, items) }));
export const POST = route('POST /garments', ({ db, input }) => createGarment(db, input), async (g) => garmentView(g));
